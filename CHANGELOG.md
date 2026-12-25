# Changelog

## 0.2.0

No function was removed or renamed.

### Breaking

- Android: the package no longer includes Apple's MusicKit library, which Apple distributes under its own terms. For Android sign-in, download your own copy from Apple and set `androidMusicKitAar` in the config plugin. See "Android: add Apple's library" in the README. Without it apps still build, and sign-in rejects with `E_ANDROID_SDK_MISSING`. iOS needs no change.

### Changed

- `getAllRecentlyPlayedTracks()` rejects when its first request fails. It used to return `[]`, so an expired user token looked like an empty history.
- API errors are real `Error` objects. They still have `code`, `message` and `status`. If you use `instanceof Error` to detect network failures, check `error.status` instead.
- `simplifyTrack()` returns `''` or `0` for details Apple leaves out, instead of `undefined`.
- iOS: `getPlaybackState()` returns `unknown` until the user gives access. It used to look like `stopped`.
- iOS: `artworkUrl` is `null` when MusicKit only has artwork that is private to the device.
- iOS: `durationMs` is exact, and `null` when unknown. It was rounded down to whole seconds, and `0` when unknown.
- Android: `E_NO_ACTIVITY` and `E_AUTH_LAUNCH_FAILED` replace `E_NO_CONTEXT` and `E_NO_LAUNCHER`.
- Android: `getUserToken()` rejects with `E_APPLE_MUSIC_NOT_INSTALLED` when the Apple Music app is missing. It used to resolve with an object instead of a token.
- Android: leaving the sign-in screen with the back gesture reports `USER_CANCELLED` instead of `UNKNOWN`.
- Tests that mock `expo-modules-core` for this package must mock `requireOptionalNativeModule` from `expo` instead.

### Fixed

- Android: apps that target SDK 31 or later no longer fail at manifest merge. The config plugin adds the missing `android:exported`.
- Android: `allowBackup` and `supportsRtl` conflicts with Apple's library are resolved by the config plugin.
- Android: sign-in results are no longer lost when the activity is recreated, and overlapping calls share one sign-in.
- iOS: `requestAuthorization(developerToken)` no longer rejects because of the extra argument.
- iOS: a missing `NSAppleMusicUsageDescription` rejects with a clear error instead of ending the app.
- iOS: the playback state is read on the main thread, and music videos include their details.
- `debugToken()` decodes base64url and UTF-8.
- `formatArtworkUrl()` rounds the size, because Apple returns 404 for fractional sizes.
- The config plugin uses `expo/config-plugins`, so it also resolves with strict package managers.

### Added

- `types` option on `getRecentlyPlayedTracks()` and `getAllRecentlyPlayedTracks()`, to include songs played from the user's library.
- `throwOnError` option on `getUserStorefront()`.
- All ten documented resource types in `searchCatalog()`.
- A development warning when the native module is not in the build.
- `warnings` in the result of `debugToken()`.
- `appleCode` and `title` on API errors.
- `androidMusicKitAar` option in the config plugin.
- Tests, CI and an example app.

### Removed

- The `expo-modules-core` peer dependency. `expo` already includes it.

## 0.1.0

First release.
