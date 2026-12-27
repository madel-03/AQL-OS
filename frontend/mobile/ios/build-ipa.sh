#!/bin/bash
# Run from macOS with Xcode. No signing key is read or exported.
set -euo pipefail
cd "$(dirname "$0")"
if ! command -v xcodebuild >/dev/null || ! xcrun --sdk iphoneos --show-sdk-path >/dev/null; then
  echo "Select the full Xcode installation with the iPhoneOS SDK." >&2
  exit 1
fi
test -s Locken/Config.json
out="$(mktemp -d "${TMPDIR:-/tmp}/locken.XXXXXX")"
trap 'rm -rf -- "$out"' EXIT
xcodebuild -project Locken.xcodeproj -scheme Locken -configuration Release \
  -sdk iphoneos -destination 'generic/platform=iOS' -derivedDataPath "$out/Derived" \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" build
app="$out/Derived/Build/Products/Release-iphoneos/Locken.app"
test -s "$app/Locken"
test -s "$app/Config.json"
/usr/bin/plutil -lint "$app/Info.plist"
test "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Info.plist")" = app.locken.mobile
test "$(/usr/libexec/PlistBuddy -c 'Print :DTPlatformName' "$app/Info.plist")" = iphoneos
/usr/bin/lipo "$app/Locken" -verify_arch arm64
mkdir -p "$out/Payload"
ditto "$app" "$out/Payload/Locken.app"
(cd "$out" && ditto -c -k --keepParent Payload Locken-unsigned.ipa)
unzip -tq "$out/Locken-unsigned.ipa"
cp "$out/Locken-unsigned.ipa" ./Locken-unsigned.ipa
shasum -a 256 Locken-unsigned.ipa
