const assert = require('node:assert/strict');
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { after, test } = require('node:test');
const withAppleMusicKit = require('../app.plugin.js');

const PACKAGE = 'com.apple.android.music';
const CALLBACK = 'com.apple.android.sdk.authentication.SDKUriHandlerActivity';

const projectRoot = mkdtempSync(path.join(tmpdir(), 'apple-music-kit-'));
after(() => rmSync(projectRoot, { recursive: true }));
writeFileSync(path.join(projectRoot, 'musickitauth.aar'), '');
const withAar = { androidMusicKitAar: './musickitauth.aar' };

const runMod = async (config, platform, mod, modResults) =>
  (
    await config.mods[platform][mod]({
      ...config,
      modResults,
      modRequest: {
        projectRoot,
        platformProjectRoot: path.join(projectRoot, platform),
        nextMod: (c) => c,
      },
    })
  ).modResults;

const infoPlist = (options, plist = {}) =>
  runMod(withAppleMusicKit({ name: 'app', slug: 'app' }, options), 'ios', 'infoPlist', plist);

const androidManifest = (manifest, options) =>
  runMod(withAppleMusicKit({ name: 'app', slug: 'app' }, options), 'android', 'manifest', {
    manifest: { $: { 'xmlns:android': 'http://schemas.android.com/apk/res/android' }, ...manifest },
  });

const appGradle = async (contents, options) =>
  (
    await runMod(withAppleMusicKit({ name: 'app', slug: 'app' }, options), 'android', 'appBuildGradle', {
      language: 'groovy',
      contents,
    })
  ).contents;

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

test('rejects options that are not strings', () => {
  for (const name of ['appleMusicUsageDescription', 'androidMusicKitAar']) {
    assert.throws(
      () => withAppleMusicKit({ name: 'app', slug: 'app' }, { [name]: true }),
      new RegExp(`${name} must be a string`)
    );
  }
});

test('Android: adds the app dependency on Apple\'s library once', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  const original = 'android {\n}\n\ndependencies {\n}\n';
  const once = await appGradle(original, withAar);
  assert.ok(once.startsWith(original.trimEnd()));
  assert.match(once, /\n    implementation\(files\("\.\.\/\.\.\/musickitauth\.aar"\)\)\n/);
  assert.equal(await appGradle(once, withAar), once);
  assert.equal(warn.mock.callCount(), 0);

  // Removing the option removes the dependency.
  assert.equal(await appGradle(once), original);
});

test('Android: a missing library file stops prebuild', async () => {
  for (const androidMusicKitAar of ['./missing.aar', '.']) {
    await assert.rejects(appGradle('', { androidMusicKitAar }), /no \.aar file at/);
  }
});

test('Android: exports the callback activity only with Apple\'s library', async () => {
  const activities = (result) => result.manifest.application[0].activity ?? [];
  assert.deepEqual(activities(await androidManifest({ application: app() })), []);

  const first = await androidManifest({ application: app() }, withAar);
  const expected = [{ $: { 'android:name': CALLBACK, 'android:exported': 'true' } }];
  assert.deepEqual(activities(first), expected);
  assert.deepEqual(activities(await androidManifest(first.manifest, withAar)), expected);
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
  }, withAar);
  assert.equal(
    both.manifest.application[0].$['tools:replace'],
    'android:allowBackup,android:supportsRtl'
  );
  assert.equal(both.manifest.$['xmlns:tools'], 'http://schemas.android.com/tools');

  const none = await androidManifest({ application: app() }, withAar);
  assert.equal(none.manifest.application[0].$['tools:replace'], undefined);

  const noLibrary = await androidManifest({ application: app({ 'android:allowBackup': 'false' }) });
  assert.equal(noLibrary.manifest.application[0].$['tools:replace'], undefined);
});

test('Android: keeps existing tools:replace entries and is idempotent', async () => {
  const first = await androidManifest({
    application: app({
      'android:allowBackup': 'false',
      'tools:replace': 'android:label, android:allowBackup',
    }),
  }, withAar);
  const second = await androidManifest(first.manifest, withAar);
  assert.equal(
    second.manifest.application[0].$['tools:replace'],
    'android:label,android:allowBackup'
  );
});
