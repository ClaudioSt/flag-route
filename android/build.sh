#!/bin/bash
# Baut FlagPlaybook.apk ohne Gradle. Aufruf: ANDROID_SDK=/pfad/zum/sdk ./build.sh
set -e
cd "$(dirname "$0")"
BT="$ANDROID_SDK/build-tools/34.0.0"; JAR="$ANDROID_SDK/platforms/android-34/android.jar"
rm -rf out && mkdir -p out/classes out/dex
# App-Variante der Seite erzeugen: gleiche Datei, nur mit eingebauten statt geladenen Schriften
sed 's#<link rel="stylesheet" href="https://fonts.googleapis.com[^>]*>#<link rel="stylesheet" href="fonts.css">#' ../index.html > assets/index.html
grep -q 'href="fonts.css"' assets/index.html
# Optional: Adresse des Team-Servers fest einbauen, z. B. TEAM_SERVER=https://playbook.verein.de/api.php
if [ -n "$TEAM_SERVER" ]; then sed -i "s#TEAM_SERVER=\"\"#TEAM_SERVER=\"$TEAM_SERVER\"#" assets/index.html; grep -q "TEAM_SERVER=\"$TEAM_SERVER\"" assets/index.html; fi
"$BT/aapt2" compile --dir res -o out/res.zip
"$BT/aapt2" link -o out/base.apk -I "$JAR" --manifest AndroidManifest.xml -A assets out/res.zip \
  --min-sdk-version 24 --target-sdk-version 34 --version-code "${VERSION_CODE:-1}" --version-name "${VERSION_NAME:-0.1}"
javac -source 8 -target 8 -nowarn -cp "$JAR" -d out/classes $(find src -name '*.java') 2>&1 | grep -v "warning:" || true
"$BT/d8" --lib "$JAR" --min-api 24 --output out/dex $(find out/classes -name '*.class')
(cd out/dex && zip -q -j ../base.apk classes.dex)
"$BT/zipalign" -f 4 out/base.apk out/aligned.apk
[ -f keystore.jks ] || keytool -genkeypair -keystore keystore.jks -storepass flagplaybook -keypass flagplaybook \
  -alias flag -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Flag Playbook" 2>/dev/null
"$BT/apksigner" sign --ks keystore.jks --ks-pass pass:flagplaybook --key-pass pass:flagplaybook --out ../FlagPlaybook.apk out/aligned.apk
"$BT/apksigner" verify --verbose ../FlagPlaybook.apk | head -5
"$BT/aapt2" dump badging ../FlagPlaybook.apk | head -4
