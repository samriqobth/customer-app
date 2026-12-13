// index.native.tsx
import Config from './src/env';
import React, { lazy } from 'react';
import { AppRegistry, LogBox } from 'react-native';
import BootSplash from 'react-native-bootsplash';
import StartupGate from './src/ui/StartupGate';
import { name as appName } from './app.json';
import 'react-native-get-random-values';
import 'react-native-gesture-handler';

// Refusals the app already handles and shows to the customer, which the Storefront SDK also
// logs with console.error (in development that opens the red error overlay).
LogBox.ignoreLogs(['Error fetching service quotes']);

const Application = lazy(() => import('./App'));
const hideBlockedSplash = () => { BootSplash.hide().catch(() => console.warn('Unable to hide startup splash')); };

function Root() {
    return <StartupGate config={Config} Application={Application} onBlocked={hideBlockedSplash} diagnostics={__DEV__} />;
}
AppRegistry.registerComponent(appName, () => Root);
