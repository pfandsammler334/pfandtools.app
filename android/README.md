# PS334 Tools for Android

This Android app bundles the website files locally. The 19 browser tools work
offline after installation. The Android WebView stores theme/language settings
on the device and can save generated downloads to `Downloads/PS334 Tools`.
The Android-specific stylesheet centers page titles and the home hero and
increases touch targets without changing the public website.

Feedback/contact forms, Discord webhooks, external links, and anything that
sends data still need an internet connection. External links open in the
matching Android app or browser.

On startup, the app checks the latest stable GitHub Release (at most once every
24 hours) and asks before downloading a newer APK. The APK is saved to Downloads;
the user must open it and approve Android's installer. Updates are never
downloaded or installed silently.

## Build

Requires JDK 17, Android SDK Platform 35, Android Build Tools 35.0.0, and
Gradle 8.9. From the project root on Windows:

```powershell
powershell -ExecutionPolicy Bypass -File .\desktop\build-android.ps1
```

The installable debug APK is written to:

```text
app/build/outputs/apk/debug/app-debug.apk
```

The debug APK is signed with this Windows account's Android debug key. Rebuilds
on the same computer can update the installed app; builds on another machine
may use a different key and require uninstalling the previous build first.
For another APK with the same `versionName`, increase `versionCode` (or pass
`-AndroidVersionCode`, e.g. `10003`) so Android can install it as an update.

## Local website assets

The app's `app/src/main/assets/` directory contains the static site pages,
styles, scripts, translations, images, and tool pages. Update those files from
the website source when publishing a new Android version.
