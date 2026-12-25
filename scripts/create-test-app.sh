#!/usr/bin/env bash
# Makes the example app on a given Expo SDK, with this package installed from its npm tarball.
# Usage: scripts/create-test-app.sh <sdk> <android|ios> <folder>
set -euo pipefail

sdk=$1 platform=$2 app=$3
repo=$(cd "$(dirname "$0")/.." && pwd)
export CI=1

cd "$repo"
npm ci --ignore-scripts --no-audit --no-fund
tarball="$repo/$(npm pack --silent | tail -1)"

npx --yes create-expo-app@latest "$app" --template "blank-typescript@sdk-$sdk" --no-install
cp example/App.tsx example/app.json "$app/"
cd "$app"
npm install "$tarball" --no-audit --no-fund

# Signed with a throwaway key: Apple refuses it, but the app can show that it does.
key=$(mktemp)
openssl ecparam -name prime256v1 -genkey -noout | openssl pkcs8 -topk8 -nocrypt -out "$key"
echo "EXPO_PUBLIC_APPLE_DEVELOPER_TOKEN=$(node "$repo/example/scripts/make-token.mjs" "$key" ABC123DEFG DEF123GHIJ 7)" > .env.local

npx expo prebuild --platform "$platform" --no-install
