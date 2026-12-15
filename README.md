# Flag Playbook 5v5

Spielzüge für 5-gegen-5 Flag Football zeichnen und abspielen: Angriff mit Haupt- und Optionsrouten,
Verteidigung mit Manndeckung, Zonen und Rusher, beides zusammen als Simulation.

## Aufbau

- `index.html` – die gesamte Anwendung in einer Datei (Oberfläche, Datenmodell, Simulation). Läuft direkt im Browser.
- `android/` – dünne Android-Hülle, die dieselbe Seite offline in einer WebView zeigt.
  - `build.sh` baut die APK ohne Gradle (aapt2, javac, d8, apksigner).
  - `assets/fonts*` – eingebaute Schriften (Barlow, Barlow Condensed), damit die App ohne Netz läuft.
  - `assets/index.html` wird beim Bauen aus `../index.html` erzeugt und ist nicht eingecheckt.

## Bedienung

- Am Handy gibt es zwei Ansichten: die Übersicht (Kacheln mit Vorschau für Spielzüge und Verteidigungen) und den Spielzug.
  Am Desktop stehen Übersicht, Feld und Einstellungen nebeneinander.
- Ein Spielzug hat zwei Modi. Im Zeichenmodus werden Spieler und Routen bearbeitet, im Abspielmodus läuft die Simulation
  und ein Tipp aufs Feld verschiebt nichts.
- Unter dem Feld: Verteidigung wechseln (auch während des Abspielens) und ein Zähler für Warnungen. Eine Warnung antippen
  springt zu dem Zeitpunkt, an dem sie auftritt.
- Die Android-Zurück-Taste ruft `window.ffBack()` auf: Die Seite schließt ihre oberste Ebene und meldet, ob noch etwas offen war.
- Geladene und eingelesene Daten laufen durch `normalize()`. Was sich nicht lesen lässt, wird unter dem Speicherschlüssel
  `ffpb-draft-v1-defekt` abgelegt statt überschrieben.

## Teilen und Sichern

- **Teilen:** „Teilen“ im Spielzug erzeugt einen Link auf die öffentlich gehostete Seite. Der Spielzug (und die gewählte
  Verteidigung) steckt vollständig hinter dem `#`, hochgeladen wird nichts. Wer den Link öffnet, bekommt den Spielzug in
  sein eigenes, lokales Playbook. Format: `pack()`/`unpack()` in `index.html`, mit Versionsnummer und Längenprüfung.
  Alte Formate müssen lesbar bleiben, weil verschickte Links länger leben als die Version, die sie erzeugt hat.
- **Öffentliche Seite:** GitHub Pages aus dem Ordner `docs/` (Repository-Einstellungen → Pages → Branch `main`, Ordner `/docs`).
  `./pages.sh` erzeugt `docs/` aus `index.html` mit mitgelieferten Schriften. Nach jeder Änderung an `index.html` ausführen
  und mit einchecken; jeder Push auf `main` ist danach sofort für alle live.
  Nie eine im Artifact gespeicherte Kopie der Seite einchecken: sie enthält das Playbook.
- **Sichern:** „Als Datei sichern“ schreibt das ganze Playbook als JSON. „Datei einlesen“ ersetzt das Playbook; der Stand
  davor bleibt unter `ffpb-draft-v1-vorher` abrufbar.

## Tests

    node tests/smoke.js

Spielt die wichtigsten Bedienwege in einem emulierten Handy durch (Playwright mit Chromium) und endet mit Code 1,
wenn eine Erwartung nicht stimmt. Vor jedem Push ausführen.

## APK bauen

Voraussetzungen: JDK, Android SDK mit `platforms;android-34` und `build-tools;34.0.0`.

    ANDROID_SDK=/pfad/zum/sdk VERSION_CODE=3 VERSION_NAME=0.3 android/build.sh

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
