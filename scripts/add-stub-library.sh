#!/usr/bin/env bash
# Adds a stand-in for Apple's MusicKit .aar to a test app: the same manifest problems, no Apple code.
# Usage: scripts/add-stub-library.sh <app folder>
set -euo pipefail

app=$1
package=com.apple.android.sdk.authentication
work=$(mktemp -d)
platform=$(find "$ANDROID_HOME/platforms" -name android.jar | sort -V | tail -1)

mkdir -p "$work/src" "$work/classes" "$work/aar" "$app/vendor"
echo "package $package; public class SDKUriHandlerActivity extends android.app.Activity {}" > "$work/src/SDKUriHandlerActivity.java"
javac --release 8 -classpath "$platform" -d "$work/classes" "$work/src/SDKUriHandlerActivity.java"
jar cf "$work/aar/classes.jar" -C "$work/classes" .
touch "$work/aar/R.txt"
cat > "$work/aar/AndroidManifest.xml" <<XML
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="$package">
  <uses-sdk android:minSdkVersion="21" />
  <application android:allowBackup="true" android:supportsRtl="true">
    <activity android:name="$package.SDKUriHandlerActivity">
      <intent-filter>
        <action android:name="android.intent.action.VIEW" />
        <category android:name="android.intent.category.DEFAULT" />
        <data android:scheme="musicsdk" android:host="\${applicationId}" />
      </intent-filter>
    </activity>
  </application>
</manifest>
XML
(cd "$work/aar" && jar cfM "$app/vendor/stub.aar" .)

cd "$app"
node -e "
const fs = require('fs');
const app = JSON.parse(fs.readFileSync('app.json', 'utf8'));
app.expo.android.allowBackup = false;
app.expo.plugins[0][1].androidMusicKitAar = './vendor/stub.aar';
fs.writeFileSync('app.json', JSON.stringify(app, null, 2));
"
CI=1 npx expo prebuild --platform android --no-install
