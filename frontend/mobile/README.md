# Locken mobile

Android includes the React application. iPhone and iPad use native SwiftUI screens, Keychain and a direct API client. Each platform uses the same account and backend.

## Build from frontend/

Use Node 24, the installed frontend dependencies, and the adjacent backend folder. The build reads public production settings from Vite and the shared desktop brand and deployment JSON files. Only public browser settings belong in VITE_ variables. LOCKEN_SITE can override the HTTPS site origin. The API and verification service must allow that origin.

- `npm run build:android` creates `releases/Locken-preview.apk`. Install a JDK (17 or 21) and set ANDROID_HOME to an Android SDK containing platform 36 and build-tools 36.0.0. The preview key and password stay under the ignored .mobile folder. Preserve them locally to update an existing test installation. Use separate release signing for distribution.
- `npm run build:ios` creates a self-contained Xcode project in `releases/iOS`. The native sources in mobile/ios are templates. Open the generated copy on macOS for signing and testing. Target iOS 16.4 or later. This command does not produce a signed IPA.
- `npm run build:mobile` creates the installable site in `dist`. Deploy at the root of the configured HTTPS origin. On iPhone, use Safari's share menu to add the site to the Home Screen. No account responses are stored in the offline shell cache.
- `npm run test:mobile` checks Android and web after the above commands. It uses the backend's Puppeteer dependency, local HTTP on loopback, mock sessions, simulated audio and stub data. It does not verify native permissions or external services.

- `npm run test:ios` checks the generated Xcode project, native routes and the verification callback. See mobile/ios/README.md for the two static verification files to deploy and the command to run on a Mac.

## Before distributing

Test on devices with a recent system WebView or WebKit. Verify the login challenge, sign-in, the two languages, keyboard, audio denial and approval, background cancellation, review before sending, attachment selection and PDF/Word/Markdown export. Check Android back navigation and the iOS share sheet. Android preview exports support files up to 16 MiB. Cloud capabilities require connectivity. Device-only information stays in each installation. The mobile shells do not install the Windows control bridge.
