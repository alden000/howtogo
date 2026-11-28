#!/usr/bin/env bash
# QA-93: refuse a dist that is not the release build (the components gallery is a dev/QA-only entry).
set -euo pipefail
DIST="$1"
[ -f "$DIST/index.html" ] || { echo "release-check FAIL: $DIST has no index.html (build first: qa/scripts/build-release.sh)"; exit 1; }
if [ -e "$DIST/gallery.html" ] || grep -rqs --include='*.html' 'gallery' "$DIST/index.html"; then
  echo "release-check FAIL: $DIST is a gallery build (gallery.html present); use qa/.out/dist-rel"; exit 1
fi
echo "release-check ok: $DIST (no gallery)"
