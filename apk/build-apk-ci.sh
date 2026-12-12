#!/bin/bash
# Madagascar Battle Royale 3D — APK WebView, version CI (GitHub Actions).
# Meme chaine que build-apk-v100.sh (aapt2 + javac + d8 + zipalign + apksigner,
# sans Gradle), mais chemins portables : SDK via $ANDROID_HOME, JDK via le PATH.
# Signature : si KS_BASE64 + KS_PASS sont fournis (secrets GitHub), le vrai
# keystore est utilise (mises a jour par-dessus la v1.0 possibles). Sinon un
# keystore ephemere est genere : l'APK s'installe, mais il faudra desinstaller
# la v1.0 avant (signature differente).
set -euo pipefail
cd "$(dirname "$0")"
APP_DIR="$(cd .. && pwd)"

: "${ANDROID_HOME:?ANDROID_HOME manquant}"
BT="$ANDROID_HOME/build-tools/36.0.0"
PLATFORM="$ANDROID_HOME/platforms/android-36/android.jar"
OUT_APK="$PWD/build/app-signed.apk"

# 1) Jeu : un seul fichier dist/index.html (vite-plugin-singlefile).
if [ ! -f "$APP_DIR/dist/index.html" ]; then
  (cd "$APP_DIR" && npm ci && npm run build)
fi
rm -rf app/src/main/assets
mkdir -p app/src/main/assets
cp "$APP_DIR/dist/index.html" app/src/main/assets/index.html

# 2) Keystore.
rm -rf build
mkdir -p build/gen build/classes build/dex
KS="$PWD/build/ci.keystore"
if [ -n "${KS_BASE64:-}" ]; then
  echo "$KS_BASE64" | base64 -d > "$KS"
  : "${KS_PASS:?KS_PASS manquant (secret GitHub)}"
else
  KS_PASS="${KS_PASS:-mbr3d-ci-pass}"
  keytool -genkeypair -keystore "$KS" -storepass "$KS_PASS" -alias mbr3d \
    -keypass "$KS_PASS" -keyalg RSA -keysize 2048 -validity 10950 \
    -dname "CN=Madagascar Battle Royale 3D,O=NAMAKO,C=MG" >/dev/null 2>&1
  echo "Keystore ephemere genere (signature differente de la v1.0)."
fi

# 3) Build APK (identique a la v1.0 livree).
"$BT/aapt2" compile --dir app/src/main/res -o build/res.zip

"$BT/aapt2" link -o build/app-unsigned.apk \
  --auto-add-overlay \
  -I "$PLATFORM" \
  --manifest app/src/main/AndroidManifest.xml \
  --min-sdk-version 24 --target-sdk-version 36 \
  --version-code 2 --version-name 1.0.1 \
  --java build/gen \
  -R build/res.zip

javac -encoding UTF-8 -source 8 -target 8 -bootclasspath "$PLATFORM" \
  -d build/classes \
  $(find build/gen app/src/main/java -name '*.java')

"$BT/d8" --lib "$PLATFORM" --output build/dex \
  $(find build/classes -name '*.class')

(cd build/dex && zip -q ../app-unsigned.apk classes.dex)
(cd app/src/main && zip -q -r ../../../build/app-unsigned.apk assets)

"$BT/zipalign" -f 4 build/app-unsigned.apk build/app-aligned.apk

"$BT/apksigner" sign --ks "$KS" --ks-pass "pass:$KS_PASS" --key-pass "pass:$KS_PASS" \
  --v1-signing-enabled false --v2-signing-enabled true --v3-signing-enabled true \
  --out "$OUT_APK" build/app-aligned.apk

echo "=== VERIFICATION ==="
"$BT/aapt2" dump badging "$OUT_APK" | grep -E "package:|sdkVersion|targetSdkVersion|application-label:|launchable-activity"
"$BT/apksigner" verify --verbose "$OUT_APK"
ls -la "$OUT_APK"
md5sum "$OUT_APK"
