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

## Wristbands

- Ein Band ist eine nummerierte Auswahl von Spielzügen (Offense) oder Verteidigungen (Defense), gespeichert im optionalen
  Feld `bands` des Playbooks. Ältere Stände der App kennen das Feld nicht und lassen es beim Speichern weg.
- Die Karte wird einmal als Liste von Grundformen in Millimetern beschrieben (`cardPrims`). Daraus entstehen die Vorschau
  (`primsSvg`) und die Datei (`pdfDoc`), damit beide nicht auseinanderlaufen. Die PDF kommt ohne Bibliothek aus: reiner
  ASCII-Text, Schrift Helvetica, Maße in echter Größe, A4 mit Kopien, Schnittmarken und einer 50-mm-Kontrollstrecke.
- Beim Sichern wird der Inhalt eingefroren. Hat er sich seit der letzten Version geändert, entsteht die nächste Version
  mit Datum und einem dreistelligen Prüfcode aus Inhalt und Aufteilung. Bänder mit gleichem Code sind gleich.
- Annahmen: Die Fenstermaße (ca. 120 × 63 mm, ca. 100 × 57 mm) sind Richtwerte, keine Herstellerangaben.
  Höchstens 8 Diagramme pro Karte, weil kleinere Felder am Handgelenk nicht mehr lesbar sind; mehr Einträge ergeben mehrere Karten.

## Lernen

„Spielzüge lernen“ in der Übersicht fragt das Playbook ab, auch das Team-Playbook. Der Spieler wählt seine Position;
gefragt wird nach der eigenen Route (Kacheln mit Option und Verzögerung), als QB nach Wurfziel und Fangart, sonst nach dem
ganzen Spielzug. Gibt es ein Offense-Wristband, nennt die Frage dessen Nummer statt des Namens. Falsche Antworten kommen
in der Runde noch einmal, schwache Spielzüge in späteren Runden öfter. Der Lernstand liegt nur auf dem Gerät.

## Lesereihenfolge

In den Einstellungen eines Spielzugs legt der Trainer fest, in welcher Reihenfolge der QB die Anspielstationen ansieht (antippen in der Reihenfolge, erneut antippen entfernt), dazu optional einen kurzen Hinweis. Im Feld tragen die Stationen ihre Nummer, beim Abspielen wandert die Hervorhebung mit. Der Lernmodus fragt die Reihenfolge beim QB ab. Die Reihenfolge ist unabhängig vom festgelegten Wurf und steht weder im Spielzug-Link noch auf der Wristband-Karte.

## Call Sheet

Jeder Spielzug kann Situationen (Standard, Kurz / No-Run-Zone, Lang, Extrapunkt 1, Extrapunkt 2) und „gut gegen“ (Mann, Zone, Blitz) tragen. Das Call Sheet in der Übersicht zeigt die Spielzüge nach Situation, mit Wristband-Nummer, Filter und einer Strichliste „hat funktioniert / nicht“. Die Strichliste liegt nur auf dem Gerät, nicht im Playbook und nicht beim Team. „Neues Spiel“ leert sie, das letzte Spiel bleibt lesbar.

## Videos

Zu jedem Spielzug lassen sich bis zu fünf Video-Links hinterlegen (nur https, zum Beispiel YouTube „nicht gelistet“ oder
eine Cloud-Freigabe). Die Videos selbst liegen beim jeweiligen Dienst; gespeichert wird nur der Link. Die Links gehen mit
der Playbook-Datei und mit dem Veröffentlichen ans Team, nicht aber mit einem geteilten Spielzug-Link.

## Team

Trainer veröffentlichen ihr Playbook auf einem eigenen Server, Spieler sehen es mit einem Team-Code, ohne Konto.
Das Gerät bleibt der Speicher: Hochgeladen wird nur über den Knopf „Für Team veröffentlichen“, geladen wird nie von selbst.

- **Trainer:** Konto mit E-Mail und Passwort. Ein Team kann jeder anlegen (begrenzt auf 5 pro Tag und Anschluss).
  Weitere Trainer kommen mit einem Einmal-Code dazu.
- **Spieler:** Beitrittslink oder Team-Code. Das Team-Playbook liegt als eigene, schreibgeschützte Kopie auf dem Gerät
  und ist damit auch ohne Netz lesbar. „In mein Playbook kopieren“ übernimmt einen Spielzug zum eigenen Bearbeiten.
- **Zwei Trainer gleichzeitig:** Veröffentlicht wird nur auf dem Stand, den das Gerät kennt. Sonst fragt die Seite nach,
  statt zu überschreiben. Die letzten 20 veröffentlichten Stände bleiben auf dem Server.
- **Wer hat die neue Version?** Der Trainer sieht, wie viele Geräte der Spieler die aktuelle Version geladen haben
  („9 von 12“). Dafür meldet jedes Gerät eine Zufallskennung; der Server speichert davon nur einen Hash mit
  Versionsnummer und Tag, keinen Namen. Ein Gerät zählt 60 Tage nach seinem letzten Abruf mit, „Team verlassen“ entfernt es.
- **Gespeichert wird:** Name und E-Mail der Trainer, Passwort als Hash, das veröffentlichte Playbook. Über Spieler nichts.
  Zugriffe zählt der Server nur als gesalzenen Hash, um Rateversuche zu bremsen.

### Server einrichten (Webhosting mit PHP, z. B. Plesk)

Voraussetzung: PHP ab 8.1 mit PDO-SQLite und HTTPS.

1. `./pages.sh` ausführen. Es packt `flag-playbook-site.zip` mit Seite, Schriften und `api.php`.
2. Den Inhalt in das Web-Verzeichnis der Domain hochladen (bei Plesk `httpdocs`).
3. `https://deine-domain/api.php?selftest` aufrufen. Steht dort `"ok":true`, läuft alles. Jeder Punkt mit `false` nennt, was fehlt.
4. Beim ersten Aufruf entsteht **neben** dem Web-Verzeichnis der Ordner `flagplaybook-data` mit Datenbank und `config.php`.
   Dieser Ordner gehört in die Datensicherung.

In `flagplaybook-data/config.php` stehen:

- `signup`: `open` (jeder kann ein Team anlegen) oder `key` (nur mit dem `invite_key` darunter).
- `admin_key`: nur für den Betreiber. Damit lässt sich ein vergessenes Passwort neu setzen:

      curl -d '{"a":"reset","admin":"ADMIN_KEY","email":"trainer@verein.de","new":"neues-passwort"}' https://deine-domain/api.php

`config.php` und die Datenbank nie weitergeben und nie einchecken.

Für die App lässt sich die Adresse beim Bauen fest einbauen: `TEAM_SERVER=https://deine-domain/api.php android/build.sh`.
Ohne das fragt die App einmal nach der Adresse; ein eingefügter Beitrittslink bringt sie mit.

Wer den Server betreibt, verarbeitet personenbezogene Daten der Trainer (Name, E-Mail) und braucht dafür eine
Datenschutzerklärung auf der Seite; das Webhosting schreibt zusätzlich eigene Zugriffsprotokolle.

## Plesk mit Git

Statt das Paket von Hand hochzuladen, kann Plesk die Seite direkt aus dem Repository ziehen. Der Branch `plesk` enthält nur die fertige Seite (`index.html`, Schriften, `api.php`), nicht das übrige Repository.

1. In Plesk bei der Domain oder Subdomain **Git** öffnen, **Remote-Repository** wählen und `https://github.com/ClaudioSt/flag-route.git` eintragen (öffentlich, kein Schlüssel nötig).
2. Branch `plesk`, Bereitstellungspfad das Web-Verzeichnis der Domain (z. B. `/httpdocs`), Bereitstellung **automatisch**.
3. Optional: die von Plesk angezeigte Webhook-Adresse in GitHub unter Settings → Webhooks eintragen (Push-Ereignis). Dann kommt jede Auslieferung ohne Klick an; sonst in Plesk „Jetzt abrufen“.
4. Einmal `https://deine-domain/api.php?selftest` öffnen.

Ausgeliefert wird mit `./deploy.sh`: Das Skript lässt die Tests laufen und schreibt die Seite erst danach auf `plesk`. Ein Push auf `main` allein ändert auf dem Server nichts.

Daten und Schlüssel (`flagplaybook-data/`) liegen neben dem Web-Verzeichnis und damit außerhalb des Bereitstellungspfads; eine Auslieferung fasst sie nicht an.

## Tests

    node tests/smoke.js
    node tests/api.js        # Team-Server (braucht PHP mit SQLite); mit Adresse als Argument gegen den echten Server
    node tests/team.js       # Team-Funktion von der Seite aus: Trainer, Spieler, Konflikt

Spielt die wichtigsten Bedienwege in einem emulierten Handy durch (Playwright mit Chromium) und endet mit Code 1,
wenn eine Erwartung nicht stimmt. Vor jedem Push ausführen.

## APK bauen

Voraussetzungen: JDK, Android SDK mit `platforms;android-34` und `build-tools;34.0.0`.

    ANDROID_SDK=/pfad/zum/sdk VERSION_CODE=9 VERSION_NAME=0.9 android/build.sh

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
