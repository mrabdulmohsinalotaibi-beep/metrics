#!/usr/bin/env bash
set -euo pipefail
: "${ANDROID_PLATFORM:?Path to Android API 35 directory}" "${ANDROID_BUILD_TOOLS:?Path to Android build-tools 35.0.1 directory}"
: "${METRICS_KEYSTORE:?Private signing keystore}" "${METRICS_KEYPASS_FILE:?Path to password file}"
cd "$(dirname "$0")"
out="${1:-$PWD/out}"
mkdir -p "$out"
out="$(cd "$out" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
bt="$ANDROID_BUILD_TOOLS"
jar="$ANDROID_PLATFORM/android.jar"
"$bt/aapt2" compile --dir res -o "$work/res.zip"
mkdir "$work/java" "$work/classes" "$work/assets"
cp bridge.js "$work/assets/"
"$bt/aapt2" link -I "$jar" --manifest AndroidManifest.xml --java "$work/java" -A "$work/assets" -o "$work/base.apk" "$work/res.zip"
if command -v javac >/dev/null && command -v jar >/dev/null; then
  javac --release 8 -Xlint:-options -cp "$jar" -d "$work/classes" $(find src "$work/java" -name "*.java")
  jar cf "$work/bytecode.jar" -C "$work/classes" .
else
  : "${ECJ_JAR:?Install a JDK or provide Eclipse JDT compiler}"
  java -jar "$ECJ_JAR" -source 8 -target 8 -warn:none -cp "$jar" -d "$work/classes" $(find src "$work/java" -name "*.java")
  (cd "$work/classes" && zip -qr "$work/bytecode.jar" .)
fi
"$bt/d8" --release --lib "$jar" --min-api 26 --output "$work" "$work/bytecode.jar"
(cd "$work" && zip -q -0 base.apk classes.dex)
"$bt/zipalign" -f 4 "$work/base.apk" "$work/aligned.apk"
"$bt/apksigner" sign --ks "$METRICS_KEYSTORE" --ks-key-alias metrics-android --ks-pass "file:$METRICS_KEYPASS_FILE" --out "$out/ATHAT-Metrics-Android.apk" "$work/aligned.apk"
"$bt/apksigner" verify --verbose --print-certs "$out/ATHAT-Metrics-Android.apk"
"$bt/zipalign" -c 4 "$out/ATHAT-Metrics-Android.apk"
