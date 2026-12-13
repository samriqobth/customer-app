import { useMemo, useState, useEffect } from 'react';
import Storefront from '@fleetbase/storefront';
import Config from '../env';
import { useLanguage } from '../contexts/LanguageContext';
import { withHeaders } from '../commerce/http';

const { STOREFRONT_KEY, FLEETBASE_HOST } = Config;
export const instance = new Storefront(STOREFRONT_KEY, { host: FLEETBASE_HOST });
export const adapter = instance.getAdapter();

const hasStorefrontConfig = () => {
    return 'FLEETBASE_KEY' in Config && 'STOREFRONT_KEY' in Config;
};

const useStorefront = () => {
    const { locale } = useLanguage();
    const [storefront, setStorefront] = useState<Storefront | null>(null);
    const [storefrontAdapter, setStorefrontAdapter] = useState(adapter);
    const [error, setError] = useState<Error | null>(null);

    useEffect(() => {
        // AuthProvider owns session headers; language updates never change them.
        const headers: Record<string, string> = {
            'Accept-Language': locale || 'en',
        };

        const configuredAdapter = withHeaders(adapter, headers);

        try {
            setStorefrontAdapter(configuredAdapter);
            setStorefront(instance);
        } catch (initializationError) {
            setError(initializationError);
        }
    }, [locale]);

    return useMemo(
        () => ({
            storefront,
            adapter: storefrontAdapter,
            error,
            hasStorefrontConfig,
        }),
        [storefront, storefrontAdapter, error]
    );
};

export default useStorefront;
