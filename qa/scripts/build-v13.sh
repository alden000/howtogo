#!/usr/bin/env bash
# M7 AC 63 two-build test: build the released 1.3.0 web app (tag v1.3.0) into qa/.out/dist-13, once.
# A detached git worktree under qa/.out/v13-src (gitignored .out), its own `npm ci`, a release build, then the
# worktree is removed again. Nothing is deployed and nothing outside qa/.out is written.
#   qa/scripts/build-v13.sh          build if qa/.out/dist-13 is missing
#   FORCE=1 qa/scripts/build-v13.sh  rebuild
set -euo pipefail
QA="$(cd "$(dirname "$0")/.." && { pwd -W 2>/dev/null || pwd; })"; ROOT="$(cd "$QA/.." && { pwd -W 2>/dev/null || pwd; })"
OUT="$QA/.out/dist-13"; SRC="$QA/.out/v13-src"
if [ -f "$OUT/index.html" ] && [ -z "${FORCE:-}" ]; then echo "v13-build: cached ($OUT)"; exit 0; fi
SHELL_OPT=(); [ -x "/c/Program Files/Git/usr/bin/bash.exe" ] && SHELL_OPT=(--script-shell="C:\Program Files\Git\usr\bin\bash.exe")
cd "$ROOT"
git worktree remove --force "$SRC" >/dev/null 2>&1 || true
git worktree add --detach "$SRC" v1.3.0 >/dev/null
trap 'cd "$ROOT"; git worktree remove --force "$SRC" >/dev/null 2>&1 || true' EXIT
(cd "$SRC" && npm ci "${SHELL_OPT[@]}" --no-audit --no-fund >/dev/null 2>&1)
(cd "$SRC/src/web" && npx vite build --logLevel warn --outDir "$OUT" --emptyOutDir)
echo "v13-build: $(node -p "require('$SRC/src/web/package.json').version") → $OUT"
