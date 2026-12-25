const fs = require('node:fs');
const path = require('node:path');
const {
  AndroidConfig,
  WarningAggregator,
  withAndroidManifest,
  withAppBuildGradle,
  withInfoPlist,
} = require('expo/config-plugins');

const PLUGIN = '@beatsphere/expo-apple-music-kit';
const APPLE_MUSIC_PACKAGE = 'com.apple.android.music';
const APPLE_CALLBACK_ACTIVITY = 'com.apple.android.sdk.authentication.SDKUriHandlerActivity';
const DEFAULT_USAGE_DESCRIPTION =
  'This app needs access to Apple Music to show your listening activity.';

const GRADLE_BLOCK = new RegExp(`\\n*// @generated begin ${PLUGIN}[\\s\\S]*?// @generated end ${PLUGIN}\\n?`);

/**
 * Expo config plugin for @beatsphere/expo-apple-music-kit.
 *
 * Configures:
 * - iOS: NSAppleMusicUsageDescription in Info.plist
 * - Android: package visibility for the Apple Music app and, with `androidMusicKitAar`,
 *   Apple's MusicKit library and the manifest entries it needs
 *
 * @param {object} config - Expo config
 * @param {object} [options] - Plugin options
 * @param {string} [options.appleMusicUsageDescription] - Custom usage description for iOS
 * @param {string} [options.androidMusicKitAar] - Path from the project root to the
 *   musickitauth .aar downloaded from Apple. Android sign-in does not work without it
 */
const withAppleMusicKit = (config, options) => {
  const usageDescription = stringOption(options, 'appleMusicUsageDescription');
  const aar = stringOption(options, 'androidMusicKitAar');

  config = withInfoPlist(config, (config) => {
    config.modResults.NSAppleMusicUsageDescription =
      usageDescription ||
      config.modResults.NSAppleMusicUsageDescription ||
      DEFAULT_USAGE_DESCRIPTION;

    return config;
  });

  config = withAndroidManifest(config, (config) => {
    addAppleMusicQuery(config.modResults.manifest);
    if (aar) {
      exportCallbackActivity(config.modResults);
      preferAppAttributes(config.modResults);
    }
    return config;
  });

  config = withAppBuildGradle(config, (config) => {
    const { projectRoot, platformProjectRoot } = config.modRequest;
    if (!aar) {
      WarningAggregator.addWarningAndroid(
        PLUGIN,
        'Apple Music sign-in is off on Android. To turn it on, set androidMusicKitAar.'
      );
    }
    config.modResults.contents = setAarDependency(
      config.modResults.contents,
      aar && aarPathFromApp(projectRoot, platformProjectRoot, aar)
    );
    return config;
  });

  return config;
};

function stringOption(options, name) {
  const value = options?.[name];
  if (value && typeof value !== 'string') {
    throw new Error(`${PLUGIN}: ${name} must be a string`);
  }
  return value;
}

function aarPathFromApp(projectRoot, platformProjectRoot, aar) {
  const file = path.resolve(projectRoot, aar);
  if (!file.endsWith('.aar') || !fs.existsSync(file)) {
    throw new Error(
      `${PLUGIN}: no .aar file at ${file}. Download MusicKit for Android from Apple and check androidMusicKitAar.`
    );
  }
  return path.relative(path.join(platformProjectRoot, 'app'), file).split(path.sep).join('/');
}

// The app itself depends on the file: Android libraries can't bundle a local .aar.
function setAarDependency(contents, aarPath) {
  const cleaned = contents.replace(GRADLE_BLOCK, '\n');
  if (!aarPath) return cleaned;
  const quoted = aarPath.replace(/["\\$]/g, '\\$&');
  return `${cleaned.trimEnd()}

// @generated begin ${PLUGIN}
dependencies {
    implementation(files("${quoted}"))
}
// @generated end ${PLUGIN}
`;
}

function addAppleMusicQuery(manifest) {
  // xml2js reads an empty <queries/> as an empty string.
  const queries = (manifest.queries ?? []).filter(Boolean);
  manifest.queries = queries;

  const hasPackage = queries.some((query) =>
    query.package?.some((pkg) => pkg.$?.['android:name'] === APPLE_MUSIC_PACKAGE)
  );
  if (hasPackage) return;

  if (queries.length === 0) queries.push({});
  queries[0].package = [
    ...(queries[0].package ?? []),
    { $: { 'android:name': APPLE_MUSIC_PACKAGE } },
  ];
}

// Apple's library leaves out android:exported, which Android 12+ requires. It must be true:
// the Apple Music app opens this activity to return the user token.
function exportCallbackActivity(androidManifest) {
  const application = AndroidConfig.Manifest.getMainApplicationOrThrow(androidManifest);
  application.activity = application.activity ?? [];
  const existing = application.activity.find(
    (activity) => activity.$['android:name'] === APPLE_CALLBACK_ACTIVITY
  );
  if (existing) {
    existing.$['android:exported'] = 'true';
  } else {
    application.activity.push({
      $: { 'android:name': APPLE_CALLBACK_ACTIVITY, 'android:exported': 'true' },
    });
  }
}

// Apple's library sets both of these to true, and the build fails if the app says false.
function preferAppAttributes(androidManifest) {
  const application = AndroidConfig.Manifest.getMainApplicationOrThrow(androidManifest);
  // tools:replace may only name attributes the app sets itself.
  const names = ['android:allowBackup', 'android:supportsRtl'].filter(
    (name) => application.$[name] != null
  );
  if (names.length === 0) return;

  AndroidConfig.Manifest.ensureToolsAvailable(androidManifest);
  const existing = (application.$['tools:replace'] ?? '')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);
  application.$['tools:replace'] = [...new Set([...existing, ...names])].join(',');
}

module.exports = withAppleMusicKit;
