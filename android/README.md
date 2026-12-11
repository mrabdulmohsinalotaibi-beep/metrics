# ATHAT Metrics for Android

Signed sideloadable APK (Android 8+). The app uses the private Metrics HTTPS workspace and the standard Android WebView; opening the workspace requires a network connection. WebView data and login are separate from Chrome. No file-storage permission; the document picker opens spreadsheets, the Android print dialog prints or saves PDF, and the document picker saves aggregate CSV.

The HTML, login and archive remain the same website. Optional archive sync is part of the website, not an Android-only fork. Link this device to the same account and archive via the recovery code once. Keep the recovery code in your password manager; the service cannot reconstruct it.

## Build

Extract the official Android API 35 platform and build-tools 35.0.1. Set `ANDROID_PLATFORM`, `ANDROID_BUILD_TOOLS`, `METRICS_KEYSTORE` (alias `metrics-android`) and `METRICS_KEYPASS_FILE`. Run `android/build-apk.sh` with a JDK, or with a Java runtime and `ECJ_JAR`. Keep the signing key outside the repository; updating installed copies requires the same signature.
