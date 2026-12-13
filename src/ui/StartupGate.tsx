import React, { Suspense, useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { invalidStartupConfig } from '../commerce/startup-config';

type Props = {
    config: Record<string, unknown>;
    Application: React.ComponentType;
    onBlocked?: () => void;
    diagnostics?: boolean;
};

/** Keep SDK-dependent application modules unloaded until startup inputs are valid. */
export default function StartupGate({ config, Application, onBlocked, diagnostics = false }: Props) {
    const invalid = invalidStartupConfig(config);
    const blocked = invalid.length > 0;
    useEffect(() => {
        if (blocked) onBlocked?.();
    }, [blocked, onBlocked]);

    if (blocked) {
        return (
            <View style={styles.container} accessibilityRole="alert">
                <Text style={styles.heading}>Store unavailable</Text>
                <Text style={styles.body}>This store has not been configured correctly. Please contact support.</Text>
                {diagnostics && <Text style={styles.body}>Invalid or missing configuration: {invalid.join(', ')}</Text>}
            </View>
        );
    }
    return (
        <Suspense fallback={<View style={styles.container}><Text style={styles.body}>Loading store...</Text></View>}>
            <Application />
        </Suspense>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, padding: 24, justifyContent: 'center', alignItems: 'center', backgroundColor: '#FFFFFF' },
    heading: { fontSize: 22, fontWeight: '600', color: '#171717', textAlign: 'center', marginBottom: 12 },
    body: { fontSize: 16, color: '#525252', textAlign: 'center', marginBottom: 8 },
});
