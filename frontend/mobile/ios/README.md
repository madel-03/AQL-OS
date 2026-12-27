# Locken for iPhone and iPad

This is a SwiftUI client targeting iOS 16.4 or newer. The Xcode project uses Apple frameworks only. Config.json contains public HTTPS endpoints, an anonymous client key and the verification site key. No React bundle or hosted user interface is part of the target.

## Run

1. Open Locken.xcodeproj on a Mac with Xcode 16 or later. Choose Locken and an iPhone simulator. Run with ⌘R. For a device, select a development team and a unique app identifier under Signing & Capabilities.
2. For an unsigned simulator build in Terminal, run `xcodebuild -project Locken.xcodeproj -scheme Locken -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build`.
3. For production testing, archive from Xcode with the correct team and distribution profile. A source archive cannot be installed as an IPA.

## Build a device IPA for your own signing process

With the prepared project on macOS, run `bash build-ipa.sh`. It checks the device target, ARM64 executable, bundle identifier, client settings and archive integrity before writing `Locken-unsigned.ipa`. The output still needs signing with your own valid certificate and provisioning profile.

For a hosted build, place this folder's contents at the root of a private GitHub repository, including the hidden .github directory. Run the Locken iPhone workflow from Actions on the default branch, or push to locken-ios-build. The artifact is retained for three days. Extract Locken-unsigned.ipa from its zip before signing. No Apple signing key is used by the workflow.

## Sign-in dependency

Deploy public/locken-check.html and public/locken-check.js from the frontend at the root of the HTTPS origin specified in Config.json. Ensure the verification widget permits the hostname. Both files are included in the normal web build. Do not put service keys in this app. The temporary system authentication session performs only the verification challenge. Its callback scheme is locken-check. User credentials go directly from native fields to the configured authentication service.

## Voice

In Assistant, choose Enable “Hey Locken” and say the wake phrase with your question. The language follows the interface. The microphone stops when you leave, after the utterance, or after 45 seconds. A wake phrase alone gets a spoken acknowledgement. A question appears as a draft. Review it and tap send for a spoken reply. The device uses on-device recognition when available, otherwise system speech recognition may process audio online. The separate microphone button still supports recording and cloud transcription.

## Device checks

Check signup, verification, sign-out, session restoration, chat, file approval, background microphone cancellation, transcription review, task sync, calendar connection, research download and local lecture storage. Test both languages. Lecture notes are stored per account on this device only. The app needs internet access for server features. This iOS project does not implement Windows device control or background wake-word listening.
