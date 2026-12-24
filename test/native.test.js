const assert = require('node:assert/strict');
const { afterEach, test } = require('node:test');
const { fakeNative, loadPackage } = require('./helpers');

const playing = { status: 'playing', track: null };

// Function names and argument counts match the Swift and Kotlin modules.
const ios = () =>
  fakeNative({
    isAvailable: { args: 0, result: true },
    requestAuthorization: { args: 0, result: { authorized: true } },
    getUserToken: { args: 1, result: 'ios-user-token' },
    getAuthorizationStatus: { args: 0, result: 'authorized' },
    getPlaybackState: { args: 0, result: playing },
    signOut: { args: 0 },
  });

const android = () =>
  fakeNative({
    isAvailable: { args: 0, result: false },
    isAppleMusicAppInstalled: { args: 0, result: false },
    requestAuthorization: { args: 1, result: { authorized: true, userToken: 'android-user-token' } },
    getUserToken: { args: 1, result: 'android-user-token' },
    getAuthorizationStatus: { args: 0, result: 'notDetermined' },
    signOut: { args: 0 },
  });

const jwt = (header, payload, signature = 'sig') =>
  [header, payload]
    .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url'))
    .concat(signature)
    .join('.');

const now = () => Math.floor(Date.now() / 1000);
const header = { alg: 'ES256', kid: 'KEY1234567' };

afterEach(() => {
  delete globalThis.__DEV__;
});

test('iOS: requestAuthorization does not pass the developer token to native', async () => {
  const { native, calls } = ios();
  const kit = loadPackage({ os: 'ios', native });
  assert.deepEqual(await kit.requestAuthorization('dev-token'), { authorized: true });
  assert.deepEqual(await kit.requestAuthorization(), { authorized: true });
  assert.deepEqual(calls, [['requestAuthorization'], ['requestAuthorization']]);
});

test('Android: requestAuthorization passes the developer token to native', async () => {
  const { native, calls } = android();
  const kit = loadPackage({ os: 'android', native });
  assert.equal((await kit.requestAuthorization('dev-token')).userToken, 'android-user-token');
  await kit.requestAuthorization();
  assert.deepEqual(calls, [['requestAuthorization', 'dev-token'], ['requestAuthorization']]);
});

test('iOS: the other calls reach native', async () => {
  const { native } = ios();
  const kit = loadPackage({ os: 'ios', native });
  assert.equal(await kit.isAvailable(), true);
  assert.equal(await kit.isAppleMusicAppInstalled(), true);
  assert.equal(await kit.getUserToken('dev-token'), 'ios-user-token');
  assert.equal(await kit.getAuthorizationStatus(), 'authorized');
  assert.deepEqual(await kit.getPlaybackState(), playing);
  assert.equal(await kit.signOut(), undefined);
  assert.equal(kit.ExpoAppleMusicKitModule, native);
});

test('Android: reports a missing app and unsupported playback state', async () => {
  const kit = loadPackage({ os: 'android', native: android().native });
  assert.equal(await kit.isAvailable(), false);
  assert.equal(await kit.isAppleMusicAppInstalled(), false);
  assert.deepEqual(await kit.getPlaybackState(), { status: 'unsupported', track: null });
});

test('native errors keep their code', async () => {
  const error = Object.assign(new Error('Not installed'), { code: 'E_APPLE_MUSIC_NOT_INSTALLED' });
  const { native } = fakeNative({
    getUserToken: {
      args: 1,
      result: () => {
        throw error;
      },
    },
  });
  const kit = loadPackage({ os: 'android', native });
  await assert.rejects(kit.getUserToken('dev-token'), { code: 'E_APPLE_MUSIC_NOT_INSTALLED' });
});

test('without the native module, importing works and calls return safe values', async () => {
  const kit = loadPackage({ os: 'web' });
  assert.equal(await kit.isAvailable(), false);
  assert.equal(await kit.isAppleMusicAppInstalled(), false);
  assert.deepEqual(await kit.requestAuthorization('dev-token'), {
    authorized: false,
    error: 'Native module not available',
  });
  await assert.rejects(kit.getUserToken('dev-token'), { message: 'Native module not available' });
  assert.equal(await kit.getAuthorizationStatus(), 'notDetermined');
  assert.deepEqual(await kit.getPlaybackState(), { status: 'unsupported', track: null });
  assert.equal(await kit.signOut(), undefined);
});

test('a missing native module warns once, in development, on phones only', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {});

  await loadPackage({ os: 'ios' }).isAvailable();
  globalThis.__DEV__ = true;
  await loadPackage({ os: 'web' }).isAvailable();
  await loadPackage({ os: 'ios', native: ios().native }).isAvailable();
  assert.equal(warn.mock.callCount(), 0);

  const kit = loadPackage({ os: 'ios' });
  await kit.isAvailable();
  await kit.requestAuthorization();
  assert.equal(warn.mock.callCount(), 1);
});

test('debugToken: a good token is valid without warnings', () => {
  const { debugToken } = loadPackage();
  const payload = { iss: 'TEAM123456', iat: now(), exp: now() + 3600 };
  assert.deepEqual(debugToken(jwt(header, payload)), { valid: true, payload });
});

test('debugToken: decodes base64url and UTF-8', () => {
  const { debugToken } = loadPackage();
  const payload = { iss: 'TEAM123456', exp: now() + 3600, name: 'Björk ÿ?>~ 日本 🎵' };
  const token = jwt(header, payload);
  assert.match(token.split('.')[1], /[-_]/);
  assert.deepEqual(debugToken(token).payload, payload);
});

test('debugToken: rejects expired and malformed tokens', () => {
  const { debugToken } = loadPackage();
  const expired = debugToken(jwt(header, { iss: 'TEAM123456', exp: now() - 10 }));
  assert.equal(expired.valid, false);
  assert.match(expired.error, /^Token expired at /);
  for (const token of ['', 'a.b', 'a.!!!.c', 'a..c', undefined]) {
    const result = debugToken(token);
    assert.equal(result.valid, false);
    assert.equal(typeof result.error, 'string');
  }
});

test('debugToken: warns about tokens Apple would reject', () => {
  const { debugToken } = loadPackage();
  const result = debugToken(jwt({ alg: 'HS256' }, { exp: Date.now() + 3600_000 }, ''));
  assert.equal(result.valid, true);
  assert.equal(result.warnings.length, 5);
  assert.match(debugToken(jwt(header, { iss: 'T' })).warnings.join(), /exp is missing/);
});
