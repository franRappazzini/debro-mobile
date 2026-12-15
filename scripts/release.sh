#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
root=$PWD
: "${ANDROID_HOME:?Set ANDROID_HOME to your SDK}"
export NODE_ENV=production CI=1
tools="$ANDROID_HOME/build-tools/37.0.0"
apk="$root/artifacts/DeBro-1.6.2-arm64.apk"
gradle_flags=()
mode=release
case "${1:-}" in
  --devnet-test)
    mode=test
    apk="$root/.local/DeBro-sign-only-test.apk"
    gradle_flags=(-I ../tests/devnet.gradle) ;;
  --fixtures)
    mode=fixtures
    apk="$root/.local/DeBro-fixtures.apk"
    gradle_flags=(-I ../tests/fixtures.gradle) ;;
  ""|--sign-only) ;;
  *) echo "Usage: scripts/release.sh [--sign-only|--devnet-test|--fixtures]" >&2; exit 2 ;;
esac
if [[ "${1:-}" != "--sign-only" ]]; then
  (cd mobile && npx expo prebuild -p android --no-install && cd android &&
   ./gradlew ${gradle_flags[@]+"${gradle_flags[@]}"} :app:assembleRelease -PreactNativeArchitectures=arm64-v8a --max-workers=4)
fi
umask 077
mkdir -p .local/signing artifacts
key="$root/.local/signing/debro.p12"
pass="$root/.local/signing/password"
if [[ ! -f "$key" ]]; then
  openssl rand -hex 32 > "$pass"
  keytool -genkeypair -keystore "$key" -storetype PKCS12 -storepass:file "$pass" -alias debro -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=DeBro Mobile Hackathon"
fi
python3 scripts/check-entry.py "$mode" mobile/android/app/build/outputs/apk/release/app-release.apk
"$tools/apksigner" sign --ks "$key" --ks-pass file:"$pass" --out "$apk" mobile/android/app/build/outputs/apk/release/app-release.apk
"$tools/apksigner" verify --verbose "$apk"
shasum -a 256 "$apk"
