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
echo "docs/ aktualisiert"
