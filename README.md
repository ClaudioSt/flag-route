# Flag Playbook 5v5

Spielzüge für 5-gegen-5 Flag Football zeichnen und abspielen: Angriff mit Haupt- und Optionsrouten,
Verteidigung mit Manndeckung, Zonen und Rusher, beides zusammen als Simulation.

## Aufbau

- `index.html` – die gesamte Anwendung in einer Datei (Oberfläche, Datenmodell, Simulation). Läuft direkt im Browser.
- `android/` – dünne Android-Hülle, die dieselbe Seite offline in einer WebView zeigt.
  - `build.sh` baut die APK ohne Gradle (aapt2, javac, d8, apksigner).
  - `assets/fonts*` – eingebaute Schriften (Barlow, Barlow Condensed), damit die App ohne Netz läuft.
  - `assets/index.html` wird beim Bauen aus `../index.html` erzeugt und ist nicht eingecheckt.

## APK bauen

Voraussetzungen: JDK, Android SDK mit `platforms;android-34` und `build-tools;34.0.0`.

    ANDROID_SDK=/pfad/zum/sdk VERSION_CODE=2 VERSION_NAME=0.2 android/build.sh

Ergebnis: `FlagPlaybook.apk` im Projektordner.

### Signaturschlüssel

`android/keystore.jks` ist absichtlich nicht im Repository. Fehlt die Datei, erzeugt `build.sh` einen neuen Schlüssel.
Eine APK mit neuem Schlüssel lässt sich nicht als Update über eine ältere installieren, nur nach Deinstallation
(dabei geht das Playbook auf dem Gerät verloren). Wer Updates ausliefern will, legt deshalb den ursprünglichen
Schlüssel vor dem Bauen nach `android/keystore.jks`.

## Annahmen im Modell

Die Werte stammen nicht aus einem Regelwerk und sind in `index.html` als Konstanten gesetzt:
Feldbreite 25 Yards, Rush-Abstand 7 Yards, Passuhr 7 Sekunden, Reaktionszeit der Verteidiger 0,2 s,
Ballgeschwindigkeit 20 yd/s. Endzonen, Feldposition und No-Run-Zones fehlen noch.
