# Example app

Buttons to try `@beatsphere/expo-apple-music-kit`. It needs a real device with the Apple Music app, signed in to an Apple Music account.

1. Pack the package from the repository root, so the example runs the same files npm would get:

   ```bash
   npm ci --ignore-scripts
   npm pack
   ```

2. Install it here:

   ```bash
   cd example
   npm install ../beatsphere-expo-apple-music-kit-0.2.0.tgz
   ```

3. For Android, download [Apple's library](../README.md#android-add-apples-library), copy it to `example/vendor/`, and set `androidMusicKitAar` in the plugin options in `app.json`. Skip this for iOS.

4. Make a developer token from your [MusicKit key](../README.md#developer-token):

   ```bash
   echo "EXPO_PUBLIC_APPLE_DEVELOPER_TOKEN=$(node scripts/make-token.mjs AuthKey_XXXXXXXXXX.p8 KEY_ID TEAM_ID 7)" > .env.local
   ```

5. Run it on a connected device:

   ```bash
   npx expo run:ios --device
   npx expo run:android --device
   ```

If Xcode refuses the bundle identifier, change `com.example.applemusickit` in `app.json` to one of your own.

The token is built into this app. Do not share a build of it.
