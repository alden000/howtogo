#!/usr/bin/env bash
# QA-93 (2.0.1): the RELEASE build — exactly what `npm run build:release` deploys (no components gallery:
# HTG_GALLERY=0; same-origin API: VITE_API_BASE=) — into a QA folder (default qa/.out/dist-rel).
# Lighthouse (scripts/lighthouse.sh) and the artifact zip (scripts/artifact.sh) measure / ship this build.
# The gallery build (qa/.out/dist) stays for the dev-e2e screenshots only.
set -euo pipefail
QA="$(cd "$(dirname "$0")/.." && { pwd -W 2>/dev/null || pwd; })"; OUT="${1:-$QA/.out/dist-rel}"
(cd "$QA/../src/web" && HTG_GALLERY=0 VITE_API_BASE= npx vite build --logLevel warn --outDir "$OUT" --emptyOutDir)
bash "$QA/scripts/assert-release.sh" "$OUT"
