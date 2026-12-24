// Fails when the npm tarball has a missing or unexpected file, or when versions disagree.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';

const output = JSON.parse(
  execFileSync('npm', ['pack', '--dry-run', '--ignore-scripts', '--json'], { encoding: 'utf8' })
);
// npm 12 returns an object keyed by package name instead of an array.
const [pack] = Array.isArray(output) ? output : Object.values(output);
const packed = pack.files.map((file) => file.path);

const sources = readdirSync('src').filter((file) => file.endsWith('.ts'));
const expected = [
  'LICENSE',
  'README.md',
  'CHANGELOG.md',
  'THIRD_PARTY_NOTICES.md',
  'package.json',
  'app.plugin.js',
  'expo-module.config.json',
  'android/build.gradle',
  'android/consumer-rules.pro',
  'android/libs/MusickitAuthenticationRelease.aar',
  'android/src/main/AndroidManifest.xml',
  'android/src/main/java/expo/modules/applemusickit/ExpoAppleMusicKitModule.kt',
  'ios/ExpoAppleMusicKit.podspec',
  'ios/ExpoAppleMusicKitModule.swift',
  ...sources.map((file) => `src/${file}`),
  ...sources.flatMap((file) =>
    ['.js', '.js.map', '.d.ts', '.d.ts.map'].map((ext) => `dist/${file.replace(/\.ts$/, ext)}`)
  ),
];

const missing = expected.filter((file) => !packed.includes(file));
const unexpected = packed.filter((file) => !expected.includes(file));

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const gradleVersion = readFileSync('android/build.gradle', 'utf8').match(/^version = '(.+)'$/m)?.[1];

if (missing.length || unexpected.length || gradleVersion !== version) {
  console.error({ missing, unexpected, version, gradleVersion });
  process.exit(1);
}
console.log(`Package contents OK: ${packed.length} files, version ${version}`);
