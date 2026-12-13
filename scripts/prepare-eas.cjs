// Runs in the disposable remote checkout, before native dependencies are installed.
const fs = require('node:fs');
const { EAS_BUILD_PROFILE: profile, EAS_BUILD_PLATFORM: platform, APP_IDENTIFIER: id, FLEETBASE_HOST: host } = process.env;
const build = require('../eas.json').build[profile];
if (!build || id !== build.env.APP_IDENTIFIER || !['android', 'ios'].includes(platform)) {
    throw new Error('Unexpected EAS profile, platform or application identifier');
}
if (profile === 'production' && process.env.CONFIRMED_STORE_ID !== id) {
    throw new Error('Verify the existing store identity before enabling production builds');
}
let apiUrl;
try { apiUrl = new URL(host); } catch (_) { /* reported below */ }
if (!apiUrl || !['http:', 'https:'].includes(apiUrl.protocol) || apiUrl.username || apiUrl.password || apiUrl.search || apiUrl.hash || (profile !== 'development' && apiUrl.protocol !== 'https:')) {
    throw new Error('Configure FLEETBASE_HOST for this EAS environment');
}
const configured = (key) => Boolean(process.env[key]?.trim()) && !/^(offline|ci|test)?[-_]?placeholder$/i.test(process.env[key].trim());

for (const key of ['FLEETBASE_KEY', 'STOREFRONT_KEY']) {
    if (!configured(key)) throw new Error('Configure ' + key + ' for this Storefront environment');
}
// The existing client uses Places and Routes. A qualified server proxy avoids
// shipping an unrestricted HTTP key; native Maps SDK credentials are separate.
if (!configured('GOOGLE_MAPS_PROXY') && !configured('GOOGLE_MAPS_API_KEY')) {
    throw new Error('Configure GOOGLE_MAPS_PROXY or a qualified HTTP Maps credential');
}

const socketPort = Number(process.env.SOCKETCLUSTER_PORT);
if (!configured('SOCKETCLUSTER_HOST') || !Number.isInteger(socketPort) || socketPort < 1 || socketPort > 65535 || !['true', 'false'].includes(process.env.SOCKETCLUSTER_SECURE) || !process.env.SOCKETCLUSTER_PATH?.startsWith('/')) {
    throw new Error('Configure the SocketCluster endpoint explicitly');
}
if (profile !== 'development' && process.env.SOCKETCLUSTER_SECURE !== 'true') {
    throw new Error('Use a secure SocketCluster endpoint outside development');
}

// react-native-config embeds these values in the binary. Never copy the whole environment.
const keys = ['SOCKETCLUSTER_HOST', 'SOCKETCLUSTER_PORT', 'SOCKETCLUSTER_PATH', 'SOCKETCLUSTER_SECURE', 'FLEETBASE_PUSH_APP', 'GOOGLE_MAPS_PROXY', 'GOOGLE_LOGIN_ENABLED', 'APPLE_LOGIN_ENABLED', 'APP_IDENTIFIER', 'APP_NAME', 'APP_LINK_PREFIX', 'FLEETBASE_HOST', 'FLEETBASE_KEY', 'GOOGLE_MAPS_API_KEY', 'ANDROID_MAPS_SDK_KEY', 'STOREFRONT_KEY', 'GOOGLE_CLIENT_ID', 'GOOGLE_IOS_CLIENT_ID'];
// The native Android Maps SDK uses a package/certificate-restricted key.
// HTTP Google services must not receive that key.
if (platform === 'android') {
    const nativeKey = process.env.ANDROID_MAPS_SDK_KEY;
    if (!nativeKey || nativeKey === 'offline-placeholder') {
        throw new Error('Set ANDROID_MAPS_SDK_KEY for this Android EAS environment');
    }
    if (nativeKey === process.env.GOOGLE_MAPS_API_KEY) {
        throw new Error('Use separate native Android Maps SDK and HTTP credentials');
    }
}
const lines = keys.filter(key => process.env[key]).map(key => {
    if (/[\r\n]/.test(process.env[key])) {
        throw new Error('Invalid multiline setting: ' + key);
    }
    return key + '=' + process.env[key];
});

if (platform === 'android') {
    const file = process.env.GOOGLE_SERVICES_JSON;
    const config = file && JSON.parse(fs.readFileSync(file, 'utf8'));
    const project = config?.project_info;
    const client = config?.client?.find(entry => entry.client_info?.android_client_info?.package_name === id);
    if (!project?.project_id || !project.project_number || !client?.client_info?.mobilesdk_app_id || !client.api_key?.some(key => key.current_key && key.current_key !== 'offline-placeholder')) {
        throw new Error('Provide a GOOGLE_SERVICES_JSON file matching APP_IDENTIFIER');
    }
    if (project.project_id === 'bthwani-offline' || (profile === 'development' && project.project_id !== 'bthwani-dev')) {
        throw new Error('Firebase project does not match the EAS environment');
    } else {
        fs.copyFileSync(file, 'android/app/google-services.json', fs.constants.COPYFILE_EXCL);
    }
}

if (platform === 'ios') {
    const path = 'ios/StorefrontApp.xcodeproj/project.pbxproj';
    const source = fs.readFileSync(path, 'utf8');
    const setting = 'PRODUCT_BUNDLE_IDENTIFIER = com.storefront.app;';
    if (source.split(setting).length !== 3) {
        throw new Error('Review changed Xcode target identifiers');
    }
    fs.writeFileSync(path, source.replaceAll(setting, 'PRODUCT_BUNDLE_IDENTIFIER = ' + id + ';'));
}

fs.writeFileSync('.env', lines.join('\n') + '\n', { flag: 'wx', mode: 0o600 });
