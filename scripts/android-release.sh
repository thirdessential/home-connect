#!/usr/bin/env bash
# Signed Android release APK from the committed android/ project.
# Node selection/verification lives in ONE place (android/gradle/node-env.sh, also sourced by ./gradlew),
# so this script and a plain `cd android && ./gradlew assembleRelease` always build with the same Node.
#
# Usage:  npm run android:release            build + verify signature
#         bash scripts/android-release.sh --check   verify Node + signing file only
set -euo pipefail
cd "$(dirname "$0")/.."

# shellcheck disable=SC1091
. android/gradle/node-env.sh

ks=android/keystore.properties
if [ ! -f "$ks" ] || ! grep -qE '^storePassword=.+' "$ks" || ! grep -qE '^keyPassword=.+' "$ks"; then
  echo "$ks is missing or incomplete: refusing to build (the APK would be signed with the debug key)." >&2
  exit 1
fi
echo "Release signing file present."
[ "${1:-}" = "--check" ] && exit 0

cd android
./gradlew assembleRelease --console=plain
apk=app/build/outputs/apk/release/app-release.apk
echo "APK: $PWD/$apk ($(du -h "$apk" | cut -f1))"
bt=$(ls -d "${ANDROID_HOME:-$HOME/Library/Android/sdk}"/build-tools/* | sort -V | tail -1)
"$bt/apksigner" verify --print-certs "$apk" | grep -E "^Verifies|certificate SHA-256" || true
