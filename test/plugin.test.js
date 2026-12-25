const assert = require('node:assert/strict');
const { test } = require('node:test');
const withAppleMusicKit = require('../app.plugin.js');

const PACKAGE = 'com.apple.android.music';

const runMod = async (config, platform, mod, modResults) =>
  (await config.mods[platform][mod]({ ...config, modResults, modRequest: { nextMod: (c) => c } }))
    .modResults;

const infoPlist = (options, plist = {}) =>
  runMod(withAppleMusicKit({ name: 'app', slug: 'app' }, options), 'ios', 'infoPlist', plist);

const androidManifest = (manifest, options) =>
  runMod(withAppleMusicKit({ name: 'app', slug: 'app' }, options), 'android', 'manifest', {
    manifest: { $: { 'xmlns:android': 'http://schemas.android.com/apk/res/android' }, ...manifest },
  });

const app = (attributes = {}) => [{ $: { 'android:name': '.MainApplication', ...attributes } }];
const packages = (result) =>
  result.manifest.queries.flatMap((q) => q.package ?? []).map((p) => p.$['android:name']);

test('iOS: sets the custom usage description', async () => {
  const plist = await infoPlist({ appleMusicUsageDescription: 'Custom' }, { Other: 1 });
  assert.deepEqual(plist, { Other: 1, NSAppleMusicUsageDescription: 'Custom' });
});

test('iOS: keeps an existing description, then falls back to the default', async () => {
  for (const options of [undefined, null, {}]) {
    const kept = await infoPlist(options, { NSAppleMusicUsageDescription: 'Mine' });
    assert.equal(kept.NSAppleMusicUsageDescription, 'Mine');
    assert.match((await infoPlist(options)).NSAppleMusicUsageDescription, /Apple Music/);
  }
});

test('rejects a usage description that is not a string', () => {
  assert.throws(
    () => withAppleMusicKit({ name: 'app', slug: 'app' }, { appleMusicUsageDescription: true }),
    /must be a string/
  );
});

test('Android: adds the Apple Music package query', async () => {
  for (const queries of [undefined, [], ['']]) {
    const result = await androidManifest({ application: app(), queries });
    assert.deepEqual(packages(result), [PACKAGE]);
  }
});

test('Android: keeps existing queries and does not add the package twice', async () => {
  const intent = [{ action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }] }];
  const first = await androidManifest({ application: app(), queries: [{ intent }] });
  assert.deepEqual(first.manifest.queries[0].intent, intent);
  assert.deepEqual(packages(first), [PACKAGE]);

  const second = await androidManifest(first.manifest);
  assert.deepEqual(packages(second), [PACKAGE]);

  const elsewhere = [{ intent }, { package: [{ $: { 'android:name': PACKAGE } }] }];
  assert.deepEqual(
    packages(await androidManifest({ application: app(), queries: elsewhere })),
    [PACKAGE]
  );
});

test('Android: replaces only the attributes the app sets', async () => {
  const both = await androidManifest({
    application: app({ 'android:allowBackup': 'false', 'android:supportsRtl': 'true' }),
  });
  assert.equal(
    both.manifest.application[0].$['tools:replace'],
    'android:allowBackup,android:supportsRtl'
  );
  assert.equal(both.manifest.$['xmlns:tools'], 'http://schemas.android.com/tools');

  const none = await androidManifest({ application: app() });
  assert.equal(none.manifest.application[0].$['tools:replace'], undefined);
});

test('Android: keeps existing tools:replace entries and is idempotent', async () => {
  const first = await androidManifest({
    application: app({
      'android:allowBackup': 'false',
      'tools:replace': 'android:label, android:allowBackup',
    }),
  });
  const second = await androidManifest(first.manifest);
  assert.equal(
    second.manifest.application[0].$['tools:replace'],
    'android:label,android:allowBackup'
  );
});
