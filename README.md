# @beatsphere/expo-apple-music-kit

Expo native module for Apple MusicKit on iOS and Android.

- **Sign-in**: the MusicKit permission dialog on iOS, the Apple Music app on Android
- **Now playing**: the current track in the Music app (iOS 16+)
- **User token**: for Apple Music API requests
- **Apple Music API helpers**: recently played, heavy rotation, catalog search, storefront
- **Config plugin**: sets up Info.plist and AndroidManifest

Independent project. Not affiliated with, sponsored or endorsed by Apple Inc. Apple, Apple Music and MusicKit are trademarks of Apple Inc.

## Requirements

- Expo SDK 51 or later, in a development build. Expo Go and web are not supported.
- iOS 15.1 or later, or your Expo SDK's own minimum if that is higher. `getPlaybackState()` needs iOS 16. On SDK 51, set the iOS deployment target to 15.1 with [expo-build-properties](https://docs.expo.dev/versions/latest/sdk/build-properties/).
- On Android, the Apple Music app must be installed on the device, and sign-in needs [Apple's library](#android-add-apples-library).
- A paid Apple Developer account, for the [developer token](#developer-token).

## Install

```bash
npx expo install @beatsphere/expo-apple-music-kit
```

Add the plugin to your app config, and say in your own words why your app needs access:

```js
export default {
  plugins: [
    [
      '@beatsphere/expo-apple-music-kit',
      { appleMusicUsageDescription: 'MyApp shows your friends what you are listening to.' },
    ],
  ],
};
```

Make a new build:

```bash
npx expo prebuild
npx expo run:ios   # or run:android
```

`prebuild` can recreate the `ios/` and `android/` folders. SDK 57 and later do it by default, SDK 51 to 56 only with `--clean`. If you edit those folders by hand, use the steps below instead.

### Android: add Apple's library

Android sign-in uses Apple's own library. Apple distributes it to developers under its own terms, so you download your own copy. Without it your app still builds, but Android sign-in rejects with `E_ANDROID_SDK_MISSING`.

1. Sign in to [Apple's downloads](https://developer.apple.com/download/all/?q=Android%20MusicKit) and get MusicKit for Android.
2. Copy the authentication `.aar` (`musickitauth-release-<version>.aar`) into your project, for example to `vendor/`. Do not put it in a public repository.
3. Add its path to the plugin options:

   ```js
   {
     appleMusicUsageDescription: 'MyApp shows your friends what you are listening to.',
     androidMusicKitAar: './vendor/musickitauth-release-1.1.2.aar',
   }
   ```

4. Make a new build. EAS Build does not upload files that are in `.gitignore`, so make sure it gets this one.

This package was written against version 1.1.2.

<details>
<summary>Without prebuild</summary>

1. [Install Expo modules](https://docs.expo.dev/bare/installing-expo-modules/) if your app does not have them.
2. Add `NSAppleMusicUsageDescription` to `ios/<YourApp>/Info.plist`.
3. Run `npx pod-install`.
4. For Android sign-in, add the file to `android/app/build.gradle`. The path starts from `android/app`:

   ```groovy
   dependencies {
       implementation(files("../../vendor/musickitauth-release-1.1.2.aar"))
   }
   ```

   Then add this inside `<application>` in your `AndroidManifest.xml`:

   ```xml
   <activity
     android:name="com.apple.android.sdk.authentication.SDKUriHandlerActivity"
     android:exported="true" />
   ```

5. If the Android build reports a conflict on `allowBackup` or `supportsRtl`, add `tools:replace="android:allowBackup,android:supportsRtl"` to `<application>` in your `AndroidManifest.xml`. List only the attributes your app sets.

</details>

## Quick start

### Sign in

```tsx
import {
  isAvailable,
  requestAuthorization,
  getUserToken,
} from '@beatsphere/expo-apple-music-kit';

async function connectAppleMusic(): Promise<string | null> {
  // On Android, false means the Apple Music app is not installed.
  if (!(await isAvailable())) return null;

  const developerToken = await fetchDeveloperToken(); // from your server
  const result = await requestAuthorization(developerToken);
  if (!result.authorized) return null; // result.error says why

  // Android returns the user token here. iOS needs a second call.
  return result.userToken ?? (await getUserToken(developerToken));
}
```

Save the user token in secure storage and reuse it. On Android, each `requestAuthorization()` or `getUserToken()` call opens the sign-in screen. Calls made while it is open share its result.

### Now playing (iOS 16+)

```tsx
import { getPlaybackState } from '@beatsphere/expo-apple-music-kit';

const { status, track } = await getPlaybackState();

if (status === 'playing' && track) {
  console.log(`${track.name} by ${track.artistName ?? 'unknown artist'}`);
}
```

There is no change event: call it again when your app needs a fresh value.

### Recently played

```tsx
import { getAllRecentlyPlayedTracks, simplifyTrack } from '@beatsphere/expo-apple-music-kit';

// Up to 50 tracks, newest first
const tracks = await getAllRecentlyPlayedTracks(developerToken, userToken, {
  types: ['songs', 'library-songs'],
});

const simplified = tracks.map(simplifyTrack);
// [{ id, name, artist, album, duration, artworkUrl, genres }]
```

Without `types`, Apple returns catalog plays only, not songs played from the user's own library.

### Search

```tsx
import { getUserStorefront, searchCatalog } from '@beatsphere/expo-apple-music-kit';

const storefront = await getUserStorefront(developerToken, userToken); // 'us', 'gb', 'jp'...
const { results } = await searchCatalog(developerToken, 'Daft Punk', ['songs', 'albums'], storefront, 10);
```

### Handle errors

The API helpers throw an `Error` with a `status`, Apple's `appleCode` and `title`, and `code: 'API_ERROR'`. Network failures throw the error from `fetch`.

```tsx
import { getHeavyRotation, type AppleMusicError } from '@beatsphere/expo-apple-music-kit';

try {
  await getHeavyRotation(developerToken, userToken);
} catch (error) {
  const { status } = error as AppleMusicError;
  if (status === 401) {
    // Apple refused the developer token: get a new one from your server.
  } else if (status === 403) {
    // The user token is missing, expired or revoked: ask the user to connect again.
  }
}
```

## API

### Native module

| Function | Description |
|----------|-------------|
| `isAvailable()` | iOS: `true` in any build with this package. Android: whether the Apple Music app is installed |
| `isAppleMusicAppInstalled()` | Android: whether the Apple Music app is installed. iOS: always `true` |
| `requestAuthorization(developerToken?)` | Asks for access. Returns `{ authorized, userToken?, error? }`. The token is required on Android. There, `error` is one of the `E_AUTH_FAILED` messages below, or `Apple Music app is not installed` |
| `getUserToken(developerToken)` | Returns a Music User Token, or rejects |
| `getAuthorizationStatus()` | iOS: `authorized`, `denied`, `notDetermined` or `restricted`. Android: always `notDetermined` |
| `getPlaybackState()` | Returns `{ status, track }`. `unknown` before the user gives access. `unsupported` on Android and iOS 15 |
| `signOut()` | Does nothing. Apple has no sign-out API, so delete the user token you saved |
| `debugToken(token)` | Checks a developer token's format and expiry. `warnings` lists other reasons Apple would refuse it. Does not check the signature |

Error codes from native calls:

| Code | Platform | Meaning |
|------|----------|---------|
| `E_MISSING_USAGE_DESCRIPTION` | iOS | `NSAppleMusicUsageDescription` is not in Info.plist. Add the plugin and make a new build |
| `USER_TOKEN_ERROR` | iOS | Apple gave no user token. The message has Apple's reason |
| `E_ANDROID_SDK_MISSING` | Android | [Apple's library](#android-add-apples-library) is not in this build |
| `E_MISSING_DEVELOPER_TOKEN` | Android | No developer token was passed |
| `E_APPLE_MUSIC_NOT_INSTALLED` | Android | `getUserToken()` was called without the Apple Music app installed |
| `E_AUTH_FAILED` | Android | `getUserToken()` failed. The message is one of `USER_CANCELLED`, `NO_SUBSCRIPTION`, `SUBSCRIPTION_EXPIRED`, `TOKEN_FETCH_ERROR` or `UNKNOWN` |
| `E_NO_ACTIVITY`, `E_AUTH_LAUNCH_FAILED` | Android | The sign-in screen could not open |

### Apple Music API

`dev` is the developer token, `user` is the Music User Token.

| Function | Description |
|----------|-------------|
| `getRecentlyPlayedTracks(dev, user, limit?, offset?, { types }?)` | One page of recent tracks. `limit` is 10 by default, 30 at most |
| `getAllRecentlyPlayedTracks(dev, user, { types }?)` | Up to 50 recent tracks. Rejects if the first request fails. If a later one fails, returns what it loaded |
| `getRecentlyPlayedResources(dev, user, limit?)` | Recent albums, playlists and stations. 10 at most |
| `getHeavyRotation(dev, user, limit?)` | Most played items. 10 by default |
| `searchCatalog(dev, term, types?, storefront?, limit?)` | Searches the catalog. 25 results per type at most |
| `getUserStorefront(dev, user, { throwOnError }?)` | The user's country code. Returns `'us'` if the request fails, unless `throwOnError` is `true` |
| `simplifyTrack(track)` | Turns an API track into a flat object |
| `formatArtworkUrl(url, size?)` | Fills in `{w}` and `{h}` in an artwork URL |

## Developer token

1. [Register a Media ID and create a MusicKit key](https://developer.apple.com/help/account/capabilities/create-a-media-identifier-and-private-key/) linked to it. Users see the Media ID's description as your app's name.
2. On your server, sign a [developer token](https://developer.apple.com/documentation/applemusicapi/generating-developer-tokens) with that key, using ES256:
   - header: `alg` is `ES256`, `kid` is your key ID
   - payload: `iss` is your team ID, `iat` is now, `exp` is at most 6 months ahead, both in seconds
3. Fetch the token from your app at runtime. A token built into the app stops working when it expires.

[`example/scripts/make-token.mjs`](example/scripts/make-token.mjs) shows the signing code.

## Security

- Never put the `.p8` key in your app.
- A Music User Token is a credential. Keep it in secure storage, such as `expo-secure-store`, and never log it.
- It does not identify a person. Do not use it to log someone in. Link it only to a user who is already signed in to your app and who started the connection.
- On Android, Apple's library writes the developer token and the user token to the device log, also in release builds. Remove them before you share a log.

## Apple's rules

Read these before you ship: the [Developer Program License Agreement](https://developer.apple.com/support/terms/apple-developer-program-license-agreement/) section on MusicKit, [App Review Guideline 4.5.2](https://developer.apple.com/app-store/review/guidelines/) and the [Apple Music Identity Guidelines](https://marketing.services.apple/apple-music-identity-guidelines).

- Artwork and metadata are meant to be used with playback or playlists. If your app only displays them, check with Apple first.
- Do not charge for access to Apple Music, or run ads against it.
- Do not use this data for ad targeting.

## Example app

[`example/`](example) is a small app with buttons to try the package on a device.

## License

[MIT](LICENSE). Apple's MusicKit library for Android is not part of this package and has its own terms.
