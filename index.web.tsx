import Config from './src/env';
import React, { lazy } from 'react';
import './src/utils/web-column-setup';
import 'leaflet/dist/leaflet.css';
import StartupGate from './src/ui/StartupGate';
import { createRoot } from 'react-dom/client';

const Application = lazy(() => import('./App.web'));
const rootElement = document.getElementById('root');

if (rootElement) {
    const root = createRoot(rootElement);
    root.render(<StartupGate config={Config} Application={Application} diagnostics={__DEV__} />);
}
