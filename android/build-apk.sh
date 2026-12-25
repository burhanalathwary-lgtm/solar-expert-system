#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ANDROID_DIR="$ROOT_DIR/android"
BUILD_DIR="$ANDROID_DIR/build"
DIST_DIR="$ROOT_DIR/dist"
SDK_ROOT="${ANDROID_HOME:-/opt/android-sdk}"
BUILD_TOOLS="$SDK_ROOT/build-tools/35.0.0"
ANDROID_JAR="$SDK_ROOT/platforms/android-35/android.jar"
OUT_APK="$DIST_DIR/solar-expert-system-v1.0.0.apk"

echo "[1/7] Building standalone web bundle..."
node "$ROOT_DIR/scripts/build-standalone.mjs"

echo "[2/7] Preparing build directories & icons..."
rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR/compiled" "$BUILD_DIR/gen" "$BUILD_DIR/classes" "$BUILD_DIR/dex" "$BUILD_DIR/assets" "$DIST_DIR"
python3 "$ANDROID_DIR/generate_icons.py"
cp "$DIST_DIR/solar-expert-system.html" "$BUILD_DIR/assets/index.html"

echo "[3/7] Compiling Android resources with aapt2..."
"$BUILD_TOOLS/aapt2" compile --dir "$ANDROID_DIR/res" -o "$BUILD_DIR/compiled/resources.zip"

echo "[4/7] Linking APK & generating R.java..."
"$BUILD_TOOLS/aapt2" link \
  -o "$BUILD_DIR/unsigned.apk" \
  -I "$ANDROID_JAR" \
  --manifest "$ANDROID_DIR/AndroidManifest.xml" \
  -A "$BUILD_DIR/assets" \
  --java "$BUILD_DIR/gen" \
  --auto-add-overlay \
  "$BUILD_DIR/compiled/resources.zip"

echo "[5/7] Compiling Java sources & converting to DEX..."
javac --release 11 \
  -cp "$ANDROID_JAR" \
  -d "$BUILD_DIR/classes" \
  "$BUILD_DIR/gen/com/solarexpert/app/R.java" \
  "$ANDROID_DIR/src/com/solarexpert/app/MainActivity.java"

find "$BUILD_DIR/classes" -name "*.class" > "$BUILD_DIR/classes.txt"
"$BUILD_TOOLS/d8" --min-api 21 --lib "$ANDROID_JAR" --output "$BUILD_DIR/dex" @"$BUILD_DIR/classes.txt"

cp "$BUILD_DIR/unsigned.apk" "$BUILD_DIR/with-dex.apk"
(cd "$BUILD_DIR/dex" && zip -q -j "$BUILD_DIR/with-dex.apk" classes.dex)

echo "[6/7] Aligning APK..."
"$BUILD_TOOLS/zipalign" -f -p 4 "$BUILD_DIR/with-dex.apk" "$BUILD_DIR/aligned.apk"

echo "[7/7] Signing APK (v1 + v2 + v3)..."
KEYSTORE="$BUILD_DIR/solar-academic-debug.jks"
PASS="${ANDROID_KEYSTORE_PASS:-$(python3 -c 'import secrets; print(secrets.token_hex(12))')}"
keytool -genkeypair -v \
  -keystore "$KEYSTORE" \
  -alias solar_key \
  -keyalg RSA \
  -keysize 2048 \
  -validity 3650 \
  -storepass "$PASS" \
  -keypass "$PASS" \
  -dname "CN=Solar Expert System, OU=AI Course, O=Academic Project, L=Sanaa, C=YE" \
  >/dev/null 2>&1

"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-key-alias solar_key \
  --ks-pass "pass:$PASS" \
  --key-pass "pass:$PASS" \
  --v1-signing-enabled true \
  --v2-signing-enabled true \
  --v3-signing-enabled true \
  --out "$OUT_APK" \
  "$BUILD_DIR/aligned.apk"

echo "Built APK: $OUT_APK"
"$BUILD_TOOLS/apksigner" verify --verbose --print-certs "$OUT_APK"
"$BUILD_TOOLS/zipalign" -c 4 "$OUT_APK" && echo "zipalign check: OK"
ls -lh "$OUT_APK"
sha256sum "$OUT_APK"
