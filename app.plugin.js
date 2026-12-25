const { AndroidConfig, withInfoPlist, withAndroidManifest } = require('expo/config-plugins');

const APPLE_MUSIC_PACKAGE = 'com.apple.android.music';
const DEFAULT_USAGE_DESCRIPTION =
  'This app needs access to Apple Music to show your listening activity.';

/**
 * Expo config plugin for @beatsphere/expo-apple-music-kit.
 *
 * Configures:
 * - iOS: NSAppleMusicUsageDescription in Info.plist
 * - Android: package visibility for the Apple Music app, and the app's own allowBackup and
 *   supportsRtl values taking priority over the ones in Apple's library
 *
 * @param {object} config - Expo config
 * @param {object} [options] - Plugin options
 * @param {string} [options.appleMusicUsageDescription] - Custom usage description for iOS
 */
const withAppleMusicKit = (config, options) => {
  const usageDescription = options?.appleMusicUsageDescription;
  if (usageDescription && typeof usageDescription !== 'string') {
    throw new Error('@beatsphere/expo-apple-music-kit: appleMusicUsageDescription must be a string');
  }

  config = withInfoPlist(config, (config) => {
    config.modResults.NSAppleMusicUsageDescription =
      usageDescription ||
      config.modResults.NSAppleMusicUsageDescription ||
      DEFAULT_USAGE_DESCRIPTION;

    return config;
  });

  config = withAndroidManifest(config, (config) => {
    addAppleMusicQuery(config.modResults.manifest);
    preferAppAttributes(config.modResults);
    return config;
  });

  return config;
};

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

// Apple's library sets both of these to true, and the build fails if the app says false.
function preferAppAttributes(androidManifest) {
  const application = AndroidConfig.Manifest.getMainApplication(androidManifest);
  // tools:replace may only name attributes the app sets itself.
  const names = ['android:allowBackup', 'android:supportsRtl'].filter(
    (name) => application?.$[name] != null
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
