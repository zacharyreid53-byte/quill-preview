# Quill for iPhone

A [Capacitor](https://capacitorjs.com) app around the website's `../index.html`. There is one copy of the app code: `npm run build` takes `index.html`, packs Firebase inside so it opens offline, and adds `src/native.js` for the things only the iPhone app does (daily quote notification, share menu, haptics).

Edits to `index.html` reach the website as soon as they're on `main`. They reach iPhones only with a new App Store version.

## Building on a Mac

Needs Node 24 and Xcode 26, which runs on macOS 15.6 or later. Capacitor stays on version 8 for that reason: version 9 needs Xcode 27. Move up when Apple stops accepting apps built with Xcode 26.

```
cd ios-app
npm ci
npm run open
```

In Xcode, pick your team under **App → Signing & Capabilities**, then **Product → Archive** to upload.

Or run **Upload to TestFlight** from the repository's Actions tab. It needs an App Store Connect API key with the Admin role, saved as the repository secrets `APPLE_KEY_ID`, `APPLE_ISSUER_ID` and `APPLE_PRIVATE_KEY` (the whole text of the `.p8` file).

Every pull request that touches the app is also built and opened in an iPhone simulator by `.github/workflows/ios.yml`. No Mac is needed for that check.

## Friend request and new quote notifications

`../functions` runs on Firebase (pay-as-you-go plan) and sends them. It isn't deployed by merging: run `firebase deploy --only functions --project quill-230f3`. It needs the Push Notifications key from the Apple developer account, saved in Google Secret Manager as `APNS_KEY`, and that key's id in `../functions/.env.quill-230f3` as `APNS_KEY_ID`. The app id also needs the Push Notifications capability, or the TestFlight upload stops.

## Things to keep in step

- `database.rules.json` has to be pasted into the Firebase console by hand (see the main README).
- `firebase` in `package.json` must match the version in the `gstatic.com` addresses in `index.html`. The build stops if it doesn't.
- `PrivacyInfo.xcprivacy`, `../privacy.html` and the App Privacy answers in App Store Connect describe the same data. Change them together.
