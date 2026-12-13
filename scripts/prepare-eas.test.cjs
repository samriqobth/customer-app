const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const id = require('../eas.json').build.development.env.APP_IDENTIFIER;
function run(t, overrides = {}, fixtureId = id, projectId = 'bthwani-dev') {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prepare-eas-test-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    fs.mkdirSync(path.join(dir, 'android/app'), { recursive: true });
    const firebase = path.join(dir, 'firebase.json');
    fs.writeFileSync(firebase, JSON.stringify({project_info:{project_id:projectId,project_number:'123456789012'},client:[{client_info:{mobilesdk_app_id:'test-app-id',android_client_info:{package_name:fixtureId}},api_key:[{current_key:'test-fixture-key'}]}]}));
    const env = { FLEETBASE_KEY: 'fixture-api', STOREFRONT_KEY: 'fixture-store', SOCKETCLUSTER_HOST: '127.0.0.1', SOCKETCLUSTER_PORT: '38001', SOCKETCLUSTER_PATH: '/socketcluster/', SOCKETCLUSTER_SECURE: 'false', PATH: process.env.PATH, EAS_BUILD_PROFILE: 'development', EAS_BUILD_PLATFORM: 'android', APP_IDENTIFIER: id, FLEETBASE_HOST: 'http://127.0.0.1:18000', ANDROID_MAPS_SDK_KEY: 'native-test-key', GOOGLE_MAPS_API_KEY: 'http-test-key', GOOGLE_SERVICES_JSON: firebase, ...overrides };
    const result = spawnSync(process.execPath, [path.join(__dirname, 'prepare-eas.cjs')], { cwd: dir, env, encoding: 'utf8' });
    return { result, dir };
}
test('separate native and HTTP keys and matching Firebase file', t => {
    const {result, dir} = run(t);
    assert.equal(result.status, 0, result.stderr);
    const env = fs.readFileSync(path.join(dir,'.env'),'utf8');
    assert.match(env, /^ANDROID_MAPS_SDK_KEY=native-test-key$/m);
    assert.match(env, /^GOOGLE_MAPS_API_KEY=http-test-key$/m);
    assert.ok(fs.existsSync(path.join(dir,'android/app/google-services.json')));
});
test('reject missing native key', t => {
    const {result} = run(t, {ANDROID_MAPS_SDK_KEY:''});
    assert.notEqual(result.status,0);
    assert.match(result.stderr,/Set ANDROID_MAPS_SDK_KEY/);
});
test('reject shared native and HTTP key', t => {
    const {result} = run(t, {GOOGLE_MAPS_API_KEY:'native-test-key'});
    assert.notEqual(result.status,0);
    assert.match(result.stderr,/separate native/);
});
test('reject absent or mismatched Firebase configuration', t => {
    for (const args of [[{GOOGLE_SERVICES_JSON:''}], [{},'wrong.package']]) {
        const {result} = run(t, ...args);
        assert.notEqual(result.status,0);
        assert.match(result.stderr,/matching APP_IDENTIFIER/);
    }
});

test('reject wrong or offline Firebase project', t => {
    for (const project of ['other-project','bthwani-offline']) {
        const {result} = run(t, {}, id, project);
        assert.notEqual(result.status,0);
        assert.match(result.stderr,/Firebase project does not match/);
    }
});

test('reject invalid API URL', t => {
    const {result} = run(t, {FLEETBASE_HOST:'not-a-url'});
    assert.notEqual(result.status,0);
    assert.match(result.stderr,/Configure FLEETBASE_HOST/);
});

test('reject absent storefront credentials or HTTP maps configuration', t => {
    for (const overrides of [{FLEETBASE_KEY:''}, {STOREFRONT_KEY:''}, {GOOGLE_MAPS_API_KEY:'',GOOGLE_MAPS_PROXY:''}]) {
        const {result} = run(t, overrides);
        assert.notEqual(result.status,0);
    }
});

test('reject an invalid Socket endpoint before generating environment', t => {
    const {result,dir} = run(t, {SOCKETCLUSTER_PORT:'invalid'});
    assert.notEqual(result.status,0);
    assert.match(result.stderr,/SocketCluster endpoint/);
    assert.equal(fs.existsSync(path.join(dir,'.env')),false);
});
