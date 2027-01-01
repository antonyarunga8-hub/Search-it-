# Mobile app

The app checks addresses, shows reports, and manages monitoring and alerts. Billing, business tools and security settings are on the website and in the desktop app.

## Status

The app is not in the App Store or Google Play. That needs the owner's Apple and Google developer accounts. GitHub Actions builds an Android test APK and an iOS simulator app.

## Android test build

1. Open **Actions > Mobile builds** in the repository, choose the latest successful run, and download `search-it-android-test-apk`.
2. Unzip it, copy the APK to the phone and open it. Android asks you to allow the install.

The test build is signed with a public debug key. Use it only for testing.

## Build it yourself

```bash
cd apps/mobile
EXPO_PUBLIC_API_URL=https://your-site/api pnpm exec expo run:android
EXPO_PUBLIC_API_URL=https://your-site/api pnpm exec expo run:ios      # needs a Mac with Xcode
```

A phone cannot reach `localhost` on your computer, so use an address it can open. Store builds need your own signing keys; see [Expo's guide](https://docs.expo.dev/distribution/introduction/).
