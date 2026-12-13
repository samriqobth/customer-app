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
if (!host || (profile !== 'development' && new URL(host).protocol !== 'https:')) {
    throw new Error('Configure FLEETBASE_HOST for this EAS environment');
}

// react-native-config embeds these values in the binary. Never copy the whole environment.
const keys = ['APP_IDENTIFIER', 'APP_NAME', 'APP_LINK_PREFIX', 'FLEETBASE_HOST', 'FLEETBASE_KEY', 'GOOGLE_MAPS_API_KEY', 'STOREFRONT_KEY', 'GOOGLE_CLIENT_ID', 'GOOGLE_IOS_CLIENT_ID'];
// AndroidManifest.xml always references this resource, including offline debug builds.
if (platform === 'android' && !process.env.GOOGLE_MAPS_API_KEY) {
    if (profile !== 'development') {
        throw new Error('Set the Android Maps key for this environment');
    }
    console.warn('No Android Maps key. Map tiles will be unavailable.');
    process.env.GOOGLE_MAPS_API_KEY = 'offline-placeholder';
}
const lines = keys.filter(key => process.env[key]).map(key => {
    if (/[\r\n]/.test(process.env[key])) {
        throw new Error('Invalid multiline setting: ' + key);
    }
    return key + '=' + process.env[key];
});
fs.writeFileSync('.env', lines.join('\n') + '\n', { flag: 'wx', mode: 0o600 });

if (platform === 'android') {
    const file = process.env.GOOGLE_SERVICES_JSON;
    // Only the development APK may compile offline without a Firebase registration.
    if (!file && profile === 'development') {
        console.warn('Using offline Firebase fixture. Push notifications are unavailable.');
        const fixture = {
            project_info: { project_number: '123456789012', project_id: 'bthwani-offline' },
            client: [{
                client_info: { mobilesdk_app_id: '1:123456789012:android:0123456789abcdef', android_client_info: { package_name: id } },
                api_key: [{ current_key: 'offline-placeholder' }],
            }],
            configuration_version: '1',
        };
        fs.writeFileSync('android/app/google-services.json', JSON.stringify(fixture), { flag: 'wx' });
    } else if (!file || !JSON.parse(fs.readFileSync(file, 'utf8')).client.some(client => client.client_info?.android_client_info?.package_name === id)) {
        throw new Error('Provide a GOOGLE_SERVICES_JSON file matching APP_IDENTIFIER');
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
