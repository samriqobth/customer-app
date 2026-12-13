export type StartupConfigField = 'FLEETBASE_HOST' | 'FLEETBASE_KEY' | 'STOREFRONT_KEY';

/** Validate only the client configuration, never infer that credentials are authorized. */
export function invalidStartupConfig(config: Record<string, unknown>): StartupConfigField[] {
    const invalid: StartupConfigField[] = [];
    const host = config.FLEETBASE_HOST;
    try {
        if (typeof host !== 'string' || !host.trim()) throw new Error('Missing host');
        const url = new URL(host);
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
            throw new Error('Invalid host');
        }
    } catch {
        invalid.push('FLEETBASE_HOST');
    }
    const publicKey = config.FLEETBASE_KEY;
    if (typeof publicKey !== 'string' || !publicKey.trim() || publicKey.startsWith('$') || /^(?:ci-|offline-|test-)?placeholder$/i.test(publicKey.trim())) {
        invalid.push('FLEETBASE_KEY');
    }
    // Same accepted key shapes as Storefront SDK 2; server authorization remains authoritative.
    const storefrontKey = config.STOREFRONT_KEY;
    if (typeof storefrontKey !== 'string' || storefrontKey.length <= 30 || !/^(store|network)_/.test(storefrontKey)) {
        invalid.push('STOREFRONT_KEY');
    }
    return invalid;
}
