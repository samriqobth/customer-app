import { useCallback } from 'react';
import { isResource } from '../utils';
import { get } from './use-storage';
import { useAuth } from '../contexts/AuthContext';

export function isValidCustomer(target) {
    return isResource(target, 'customer');
}

/** Compatibility entry point, not an independent session owner. */
export default function useCustomer() {
    const { customer, setCustomer, updateCustomerLocation, updateCustomerMeta, logout, registerDevice } = useAuth();
    const syncDevice = useCallback(() => {
        const token = get('token');
        if (isValidCustomer(customer) && token) {
            registerDevice(token).catch(() => console.warn('Unable to synchronize customer device'));
        }
    }, [customer, registerDevice]);
    return { customer, setCustomer, syncDevice, updateCustomerLocation, updateCustomerMeta, signOut: logout };
}
