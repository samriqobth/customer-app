import { useMemo, useState, useEffect } from 'react';
import Fleetbase from '@fleetbase/sdk';
import Config from '../env';
import { useLanguage } from '../contexts/LanguageContext';
import { withHeaders } from '../commerce/http';

const { FLEETBASE_KEY, FLEETBASE_HOST } = Config;
export let instance = new Fleetbase(FLEETBASE_KEY, { host: FLEETBASE_HOST });
export let adapter = instance.getAdapter();

const useFleetbase = () => {
    const { locale } = useLanguage();
    const [fleetbase, setFleetbase] = useState<Fleetbase | null>(null);
    const [error, setError] = useState<Error | null>(null);

    const fleetbaseAdapter = useMemo(() => {
        if (fleetbase) {
            return fleetbase.getAdapter();
        }

        return adapter;
    }, [fleetbase]);

    useEffect(() => {
        // AuthProvider owns session headers; language updates never change them.
        const headers: Record<string, string> = {
            'Accept-Language': locale || 'en',
        };

        withHeaders(adapter, headers);

        try {
            setFleetbase(instance);
        } catch (initializationError) {
            setError(initializationError);
        }
    }, [locale]);

    return { fleetbase, adapter: fleetbaseAdapter, error };
};

export default useFleetbase;
