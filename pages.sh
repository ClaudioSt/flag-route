#!/bin/bash
# Erzeugt docs/ für GitHub Pages (Einstellung: Branch main, Ordner /docs).
# Dieselbe Seite wie index.html, aber mit mitgelieferten statt von Google geladenen Schriften.
# Nach jeder Änderung an index.html ausführen und docs/ mit einchecken.
set -e
cd "$(dirname "$0")"
mkdir -p docs
sed 's#<link rel="stylesheet" href="https://fonts.googleapis.com[^>]*>#<link rel="stylesheet" href="fonts.css">#' index.html > docs/index.html
grep -q 'href="fonts.css"' docs/index.html
# Eine im Artifact gespeicherte Kopie enthielte ein Playbook; die gehört nicht auf die öffentliche Seite.
grep -q '<script type="application/json" id="playbook-data">null</script>' docs/index.html
cp android/assets/fonts.css docs/fonts.css
rm -rf docs/fonts && cp -r android/assets/fonts docs/fonts
# Paket für den eigenen Server: Seite, Schriften und Team-Server in einem Ordner zum Hochladen
rm -rf out-site && mkdir -p out-site && cp -r docs/. out-site/ && cp server/api.php out-site/
(cd out-site && rm -f ../flag-playbook-site.zip && zip -q -r ../flag-playbook-site.zip .) && rm -rf out-site
echo "docs/ aktualisiert, flag-playbook-site.zip gepackt"
