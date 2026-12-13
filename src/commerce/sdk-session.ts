import { adapter as fleetbaseAdapter } from '../hooks/use-fleetbase';
import { adapter as storefrontAdapter } from '../hooks/use-storefront';
import { replaceCustomerToken } from './http';

/** AuthProvider is the sole writer of customer credentials on the shared SDK adapters. */
export function setSdkCustomerToken(token: string | null): void {
    replaceCustomerToken(fleetbaseAdapter, token);
    replaceCustomerToken(storefrontAdapter, token);
}
