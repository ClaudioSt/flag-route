#!/bin/bash
# Schreibt die fertige Seite (Seite, Schriften, api.php) als Commit auf den Branch "plesk" und pusht ihn.
# Plesk zieht diesen Branch direkt ins Web-Verzeichnis (siehe README, "Plesk mit Git").
# Vorher laufen die Tests; schlägt einer fehl, wird nichts ausgeliefert. SKIP_TESTS=1 überspringt sie.
set -e
cd "$(dirname "$0")"
[ -z "$(git status --porcelain)" ] || { echo "Es gibt nicht eingecheckte Änderungen. Erst committen."; exit 1; }
./pages.sh
[ -z "$(git status --porcelain)" ] || { echo "docs/ war nicht aktuell. Erst ./pages.sh ausführen und einchecken."; exit 1; }
if [ -z "$SKIP_TESTS" ]; then for t in smoke api team; do node tests/$t.js | tail -1; done; fi
T=$(mktemp -d); I=$(mktemp -u); trap 'rm -rf "$T" "$I" "$I.lock"' EXIT
cp -r docs/. "$T/" && cp server/api.php "$T/"
export GIT_INDEX_FILE="$I"
git --work-tree="$T" add -A .
TREE=$(git write-tree)
unset GIT_INDEX_FILE
git fetch -q origin plesk 2>/dev/null && PARENT=$(git rev-parse -q --verify FETCH_HEAD) || PARENT=""
if [ -n "$PARENT" ] && [ "$(git rev-parse "$PARENT^{tree}")" = "$TREE" ]; then echo "plesk ist schon auf diesem Stand."; exit 0; fi
C=$(git commit-tree "$TREE" ${PARENT:+-p "$PARENT"} -m "Seite aus $(git rev-parse --short HEAD)")
git push -q origin "$C:refs/heads/plesk"
echo "Branch plesk aktualisiert: $(git rev-parse --short "$C")"
