import React, { createContext, useContext, useReducer, useMemo, useEffect, useLayoutEffect, useCallback, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { EventRegister } from 'react-native-event-listeners';
import { Customer } from '@fleetbase/storefront';
import { later, isArray, storefrontConfig } from '../utils';
import useStorage, { storage } from '../hooks/use-storage';
import useStorefront from '../hooks/use-storefront';
import { useLanguage } from './LanguageContext';
import { useNotification } from './NotificationContext';

import { authReducer } from './auth-state';
import { setSdkCustomerToken } from '../commerce/sdk-session';

// Set customer default location
const setCustomerDefaultLocation = (customer: Customer) => {
    const addresses = customer.getAttribute('addresses', []);
    const addressId = customer.getAttribute('address_id');
    if (isArray(addresses)) {
        const defaultLocation = addresses.find((address) => address.id === addressId);
        if (defaultLocation) {
            storage.setMap('_current_location', defaultLocation);
        }
    }
};

const getDefaultAddress = (customer) => {
    const addresses = customer.getAttribute('addresses', []);
    const addressId = customer.getAttribute('address_id');
    if (isArray(addresses)) {
        const defaultLocation = addresses.find((address) => address.id === addressId);
        return defaultLocation ?? addresses[0];
    }

    return null;
};

// Register customer's device and platform
const syncDevice = async (customer, token) => {
    try {
        await customer.syncDevice(token, Platform.OS);
    } catch (err) {
        throw err;
    }
};

// Remove local session data
const clearSessionData = () => {
    storage.removeItem('_current_location');
    storage.removeItem('_local_locations');
    storage.removeItem('_customer_token');
};


function useAuthValue() {
    const { storefront, adapter } = useStorefront();
    const { setLocale } = useLanguage();
    const { deviceToken } = useNotification();
    const [storedCustomer, setStoredCustomer] = useStorage<Record<string, unknown> | null>('customer', null);
    const [, setAuthToken] = useStorage<string | null>('_customer_token', null);
    const [state, dispatch] = useReducer(authReducer, {
        isSendingCode: false,
        isVerifyingCode: false,
        isSigningOut: false,
        customer: storedCustomer && typeof storedCustomer.id === 'string' && typeof storedCustomer.token === 'string' && storedCustomer.token ? new Customer(storedCustomer, adapter) : null,
        phone: null,
    });

    const principal = useRef(state.customer);
    const sessionEpoch = useRef(0);

    // An orphan legacy token cannot establish a session for another principal.
    useLayoutEffect(() => {
        const restored = storedCustomer && typeof storedCustomer.id === 'string' && typeof storedCustomer.token === 'string' && storedCustomer.token
            ? new Customer(storedCustomer, adapter) : null;
        if (principal.current?.id !== restored?.id || principal.current?.token !== restored?.token) sessionEpoch.current += 1;
        principal.current = restored;
        setSdkCustomerToken(restored?.token ?? null);
        dispatch({ type: 'RESTORE_SESSION', customer: restored });
    }, [storedCustomer, adapter]);
    useLayoutEffect(() => () => setSdkCustomerToken(null), []);

    // Keep the push token registered for the signed-in customer. The token can arrive after
    // login (e.g. once the Android 13+ notification permission is granted) or rotate at any
    // time, so register whenever either the customer or the token changes.
    const syncedDeviceRef = useRef<string | null>(null);
    useEffect(() => {
        if (Platform.OS === 'web') return;
        const customer = state.customer;
        if (!deviceToken || !customer?.token) {
            return;
        }

        const syncKey = `${customer.id}:${deviceToken}`;
        if (syncedDeviceRef.current === syncKey) {
            return;
        }

        syncedDeviceRef.current = syncKey;
        Promise.resolve(customer.syncDevice(deviceToken, Platform.OS)).catch((err) => {
            syncedDeviceRef.current = null;
            console.warn('[AuthContext] Failed to register device for push notifications:', err);
        });
    }, [deviceToken, state.customer]);

    const setCustomer = useCallback(
        (newCustomer) => {
            if (!newCustomer) {
                sessionEpoch.current += 1;
                principal.current = null;
                setSdkCustomerToken(null);
                setStoredCustomer(null);
                setAuthToken(null);
                dispatch({ type: 'UPDATE', customer: null });
                EventRegister.emit('customer.updated', null);
                return;
            }

            const customerInstance = newCustomer instanceof Customer ? newCustomer : new Customer(newCustomer, adapter);

            // Never attach another customer's token to a resource.
            if (!customerInstance.token && principal.current?.id === customerInstance.id && principal.current?.token) {
                customerInstance.setAttribute('token', principal.current.token);
            }
            if (!customerInstance.id || !customerInstance.token) throw new Error('Customer response lacks identity or session token');
            if (principal.current?.id !== customerInstance.id || principal.current?.token !== customerInstance.token) sessionEpoch.current += 1;
            principal.current = customerInstance;
            setSdkCustomerToken(customerInstance.token);
            setAuthToken(customerInstance.token);

            setStoredCustomer(customerInstance.serialize());
            dispatch({ type: 'UPDATE', customer: customerInstance });
            EventRegister.emit('customer.updated', customerInstance);
        },
        [adapter, setStoredCustomer, setAuthToken]
    );

    // Create a session from customer data/JSON
    const createCustomerSession = useCallback(async (customer, callback = null) => {
        const instance = customer instanceof Customer ? customer : new Customer(customer, adapter);
        if (!instance.id || !instance.token) throw new Error('Authentication response lacks a customer or session token');
        clearSessionData();
        setCustomerDefaultLocation(instance);
        setCustomer(instance);
        if (typeof callback === 'function') {
            callback(instance);
        }

        return instance;
    }, [adapter, setCustomer]);

    // The Storefront API accepts a saved place public id and returns address_id.
    const updateCustomerLocation = useCallback(async (location: { id: string }) => {
        const current = principal.current;
        if (!current || !location.id) throw new Error('A signed-in customer and saved address are required');
        const epoch = sessionEpoch.current;
        const response = await current.update({ place: location.id });
        if (epoch !== sessionEpoch.current) throw new Error('Customer session changed');
        if (!(response instanceof Customer) || response.id !== current.id) throw new Error('Unexpected customer update response');
        if (response.getAttribute('address_id') !== location.id) throw new Error('Server did not confirm the selected address');
        setCustomer(response);
    }, [setCustomer]);

    // Update customer meta attributes
    const updateCustomerMeta = useCallback(async (newMeta = {}) => {
        const current = state.customer?.getAttribute('meta');
        const meta = { ...(current && typeof current === 'object' && !Array.isArray(current) ? current : {}), ...newMeta };
        const epoch = sessionEpoch.current;
        try {
            const customer = await state.customer.update({ meta });
            if (epoch !== sessionEpoch.current) throw new Error('Customer session changed');
            setCustomer(customer);
        } catch (err) {
            throw err;
        }
    }, [state.customer, setCustomer]);

    // Update customer meta attributes
    const updateCustomer = useCallback(async (data = {}) => {
        const epoch = sessionEpoch.current;
        try {
            const customer = await state.customer.update({ ...data });
            if (epoch !== sessionEpoch.current) throw new Error('Customer session changed');
            setCustomer(customer);
        } catch (err) {
            throw err;
        }
    }, [state.customer, setCustomer]);

    // Register current state customer's device and platform
    const registerDevice = useCallback(async (token) => {
        try {
            await state.customer.syncDevice(token, Platform.OS);
        } catch (err) {
            throw err;
        }
    }, [state.customer]);

    // Refresh customer from server
    const refreshCustomer = useCallback(async () => {
        if (!state.customer || !state.customer.id) {
            throw new Error('No customer to refresh');
        }

        try {
            // Fetch fresh customer data from server
            const existing = state.customer;
            const epoch = sessionEpoch.current;
            const result = await existing.reload();
            if (epoch !== sessionEpoch.current || principal.current?.id !== existing.id) throw new Error('Customer session changed');
            if (!(result instanceof Customer)) throw new Error('Unexpected customer reload response');
            const freshCustomer = result;
            if (freshCustomer.id !== existing.id) throw new Error('Unexpected customer reload identity');

            // Update stored customer and state
            setCustomer(freshCustomer);
            return freshCustomer;
        } catch (err) {
            console.error('[AuthContext] Failed to refresh customer:', err);
            throw err;
        }
    }, [state.customer, setCustomer]);

    // Create Account: Send verification code
    const requestCreationCode = useCallback(
        async (phone, method = 'sms') => {
            dispatch({ type: 'CREATING_ACCOUNT', phone, isSendingCode: true });
            try {
                await storefront.customers.requestCreationCode(phone, method);
                dispatch({ type: 'CREATING_ACCOUNT', phone, isSendingCode: false });
            } catch (error) {
                console.error('[AuthContext] Account creation verification failed:', error);
                throw error;
            } finally {
                dispatch({ type: 'CREATING_ACCOUNT', phone, isSendingCode: false });
            }
        },
        [storefront]
    );

    // Create Account: Verify Code
    const verifyAccountCreation = useCallback(
        async (phone, code, attributes = {}) => {
            const epoch = sessionEpoch.current;
            dispatch({ type: 'VERIFY', isVerifyingCode: true });
            try {
                const customer = await storefront.customers.create(phone, code, attributes);
                if (epoch !== sessionEpoch.current) throw new Error('Customer session changed');
                await createCustomerSession(customer);
                dispatch({ type: 'VERIFY', customer });
            } catch (error) {
                console.error('[AuthContext] Account creation verification failed:', error);
                throw error;
            } finally {
                if (epoch === sessionEpoch.current) dispatch({ type: 'VERIFY', isVerifyingCode: false });
            }
        },
        [storefront, createCustomerSession]
    );

    // Login: Send verification code
    const login = useCallback(
        async (phone) => {
            dispatch({ type: 'LOGIN', phone, isSendingCode: true });
            try {
                await storefront.customers.login(phone);
                dispatch({ type: 'LOGIN', phone, isSendingCode: false });
            } catch (error) {
                console.error('[AuthContext] Login failed:', error);
                throw error;
            } finally {
                dispatch({ type: 'LOGIN', phone, isSendingCode: false });
            }
        },
        [storefront]
    );

    // Delete Account: Send verification code
    const deleteAccount = useCallback(async () => {
        dispatch({ type: 'DELETING_ACCOUNT', isSendingCode: true });
        try {
            await adapter.post('customers/account-closure');
            dispatch({ type: 'DELETING_ACCOUNT', isSendingCode: false });
        } catch (error) {
            console.error('[AuthContext] Delete account request failed:', error);
            throw error;
        } finally {
            dispatch({ type: 'DELETING_ACCOUNT', isSendingCode: false });
        }
    }, [adapter]);

    // Delete Account Verification: Verify code
    const verifyAccountDeletion = useCallback(
        async (code) => {
            const epoch = sessionEpoch.current;
            dispatch({ type: 'VERIFY', isVerifyingCode: true });
            try {
                await adapter.post('customers/confirm-account-closure', { code });
                if (epoch !== sessionEpoch.current) throw new Error('Customer session changed');
                setCustomer(null);
                clearSessionData();
                dispatch({ type: 'LOGOUT' });
            } catch (error) {
                console.error('[AuthContext] Delete account verification failed:', error);
                throw error;
            } finally {
                if (epoch === sessionEpoch.current) dispatch({ type: 'VERIFY', isVerifyingCode: false });
            }
        },
        [adapter, setCustomer]
    );

    // Verify code
    const verifyCode = useCallback(
        async (code) => {
            const epoch = sessionEpoch.current;
            dispatch({ type: 'VERIFY', isVerifyingCode: true });
            try {
                const customer = await storefront.customers.verifyCode(state.phone, code);
                if (epoch !== sessionEpoch.current) throw new Error('Customer session changed');
                await createCustomerSession(customer);
                dispatch({ type: 'VERIFY', customer, isVerifyingCode: false });
            } catch (error) {
                console.error('[AuthContext] Code verification failed:', error);
                if (epoch === sessionEpoch.current) dispatch({ type: 'VERIFY', isVerifyingCode: false });
                throw error;
            }
        },
        [storefront, state.phone, createCustomerSession]
    );

    // Request phone verification for authenticated user
    const requestPhoneVerification = useCallback(
        async (phone) => {
            dispatch({ type: 'LOGIN', phone, isSendingCode: true });
            try {
                await adapter.post('customers/request-phone-verification', { phone });
                dispatch({ type: 'LOGIN', phone, isSendingCode: false });
            } catch (error) {
                console.error('[AuthContext] Phone verification request failed:', error);
                dispatch({ type: 'LOGIN', phone, isSendingCode: false });
                throw error;
            }
        },
        [adapter]
    );

    // Verify phone number for authenticated user
    const verifyPhoneNumber = useCallback(
        async (code) => {
            const epoch = sessionEpoch.current;
            dispatch({ type: 'VERIFY', isVerifyingCode: true });
            try {
                const response = await adapter.post<Record<string, unknown>>('customers/verify-phone-number', { code });
                if (epoch !== sessionEpoch.current) throw new Error('Customer session changed');
                const attributes = response.customer ?? response;
                if (!attributes || typeof attributes !== 'object' || Array.isArray(attributes)) throw new Error('Invalid customer verification response');
                const customer = new Customer(Object.fromEntries(Object.entries(attributes)), adapter);
                setCustomer(customer);
                dispatch({ type: 'VERIFY', customer, isVerifyingCode: false });
            } catch (error) {
                console.error('[AuthContext] Phone verification failed:', error);
                if (epoch === sessionEpoch.current) dispatch({ type: 'VERIFY', isVerifyingCode: false });
                throw error;
            }
        },
        [adapter, setCustomer]
    );

    // Logout: Clear session
    const logout = useCallback(() => {
        // Stop sending this customer's notifications to the device once they sign out.
        const signedOutToken = state.customer?.token;
        if (Platform.OS !== 'web' && signedOutToken && deviceToken) {
            adapter.post('customers/unregister-device', { token: deviceToken }, { headers: { 'Customer-Token': signedOutToken } }).catch((err) => {
                console.warn('[AuthContext] Failed to unregister device:', err);
            });
        }
        syncedDeviceRef.current = null;

        setCustomer(null);
        dispatch({ type: 'LOGOUT', isSigningOut: true });

        // Clear storage/ cache
        clearSessionData();

        // Reset locale
        setLocale(storefrontConfig('defaultLocale', 'en'));

        const epoch = sessionEpoch.current;
        later(() => {
            if (epoch === sessionEpoch.current && !principal.current) dispatch({ type: 'LOGOUT', isSigningOut: false });
        });
    }, [setCustomer, state.customer, deviceToken, adapter, setLocale]);

    // Memoize useful props and methods
    const value = useMemo(
        () => ({
            customer: state.customer,
            phone: state.phone,
            isSendingCode: state.isSendingCode,
            isVerifyingCode: state.isVerifyingCode,
            isSigningOut: state.isSigningOut,
            isAuthenticated: !!state.customer,
            isNotAuthenticated: !state.customer,
            updateCustomerLocation,
            updateCustomerMeta,
            updateCustomer,
            refreshCustomer,
            clearSessionData,
            setCustomer,
            login,
            verifyCode,
            logout,
            requestCreationCode,
            verifyAccountCreation,
            requestPhoneVerification,
            verifyPhoneNumber,
            getDefaultAddress,
            createCustomerSession,
            syncDevice,
            registerDevice,
            deleteAccount,
            verifyAccountDeletion,
        }),
        [state, verifyCode, logout, login, verifyAccountCreation, requestCreationCode, requestPhoneVerification, verifyPhoneNumber, setCustomer, deleteAccount, verifyAccountDeletion, createCustomerSession, refreshCustomer, registerDevice, updateCustomer, updateCustomerLocation, updateCustomerMeta]
    );

    return value;
}

const AuthContext = createContext<ReturnType<typeof useAuthValue> | null>(null);

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
    const value = useAuthValue();
    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = (options: { refreshCustomer?: boolean } = {}) => {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used within an AuthProvider');
    }

    const { refreshCustomer: shouldRefresh = false } = options;
    const [isRefreshing, setIsRefreshing] = useState(false);
    const customerId = context.customer?.id;
    const refreshRef = useRef(context.refreshCustomer);
    useEffect(() => { refreshRef.current = context.refreshCustomer; }, [context.refreshCustomer]);
    useEffect(() => {
        if (!shouldRefresh || !customerId) {
            setIsRefreshing(false);
            return;
        }
        let active = true;
        setIsRefreshing(true);
        refreshRef.current().catch(() => {}).finally(() => {
            if (active) setIsRefreshing(false);
        });
        return () => { active = false; };
    }, [shouldRefresh, customerId]);

    return { ...context, isRefreshingCustomer: isRefreshing && Boolean(customerId) };

};

export const useIsAuthenticated = () => {
    const { isAuthenticated } = useAuth();
    return isAuthenticated;
};

export const useIsNotAuthenticated = () => {
    const { isNotAuthenticated } = useAuth();
    return isNotAuthenticated;
};
