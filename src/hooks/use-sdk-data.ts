import { useEffect, useId, useRef, useState } from 'react';
import useStorage from './use-storage';
import { restoreSdkInstance } from '../utils';

type DataOptions<Client, Data> = {
    persistKey?: string | null;
    defaultValue?: Data | null;
    dependencies?: readonly unknown[];
    restoreType?: string | null;
    client?: Client | null;
};
type Loaded<Data> = (data: Data) => void;
type Request<Client> = { client: Client; key: string | null; dependencies: readonly unknown[] };

const sameDependencies = (left: readonly unknown[], right: readonly unknown[]) =>
    left.length === right.length && left.every((value, index) => Object.is(value, right[index]));

/**
 * Shared SDK fetch lifecycle. Persistence is optional without conditional hooks.
 * A request that has been superseded (store, key, client or dependencies) must
 * not update either the UI or the persistent cache.
 */
export function useSdkData<Client, Data>(
    defaultClient: Client | null,
    sdkMethod: (client: Client) => Data | Promise<Data>,
    onDataLoaded?: Loaded<Data> | DataOptions<Client, Data>,
    options: DataOptions<Client, Data> = {}
) {
    const settings = typeof onDataLoaded === 'object' && onDataLoaded !== null ? onDataLoaded : options;
    const { persistKey = null, defaultValue = null, dependencies = [], restoreType = null, client = null } = settings;
    const activeClient = client ?? defaultClient;
    const transientId = useId();
    // The existing MMKV hook must have a key. In memory-only mode it is subscribed
    // to an instance-local, read-only key: no defaults or values are persisted.
    const [stored, setStored] = useStorage<Data | null | undefined>(persistKey || `__sdk_memory_${transientId}`, persistKey ? defaultValue : undefined);
    const [memory, setMemory] = useState<Data | null>(defaultValue);
    const [readyKey, setReadyKey] = useState(persistKey);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<unknown>(null);
    const requestRef = useRef<Request<Client> | null>(null);

    // The underlying native/web storage hook refreshes its value after a key
    // changes. Do not show the previous store's cached value in that render.
    useEffect(() => { setReadyKey(persistKey); }, [persistKey]);
    useEffect(() => () => { requestRef.current = null; }, []);

    // Call sites intentionally pass inline SDK methods and explicit dependencies.
    // Compare that request identity after every commit rather than restarting for
    // every new function instance or suppressing the exhaustive-deps rule.
    useEffect(() => {
        if (!activeClient || typeof sdkMethod !== 'function' || readyKey !== persistKey) {
            if (requestRef.current) {
                requestRef.current = null;
                setLoading(false);
            }
            return;
        }
        const previous = requestRef.current;
        if (previous && previous.client === activeClient && previous.key === persistKey && sameDependencies(previous.dependencies, dependencies)) return;

        const request = { client: activeClient, key: persistKey, dependencies: [...dependencies] };
        requestRef.current = request;
        setLoading(true);
        setError(null);
        Promise.resolve().then(() => sdkMethod(activeClient)).then((result) => {
            if (requestRef.current !== request) return;
            if (persistKey) setStored(result);
            else setMemory(result);
            if (typeof onDataLoaded === 'function') onDataLoaded(result);
        }).catch((cause) => {
            if (requestRef.current !== request) return;
            setError(cause);
        }).finally(() => {
            if (requestRef.current === request) setLoading(false);
        });
    }, [activeClient, sdkMethod, readyKey, persistKey, dependencies, setStored, onDataLoaded]);

    const data = persistKey ? readyKey === persistKey ? stored : defaultValue : memory;
    return { data: persistKey ? restoreSdkInstance(data, restoreType) : data, error, loading };
}
