#!/usr/bin/env bash
# 怎么去? release gate (M1–M7). One command, terse output, PASS/FAIL summary. Logs: qa/.out/logs/.
#   qa/gate.sh            full gate
#   SKIP=lighthouse,regression qa/gate.sh   skip steps by name (reported as SKIP, gate cannot PASS)
# Read-only for src/: builds go to qa/.out/dist (A, with the components gallery for the dev-e2e shots),
# qa/.out/dist-b (B, for the SW update test) and qa/.out/dist-rel (QA-93: the release build, no gallery —
# what Lighthouse measures and the artifact zips);
# Playwright never updates snapshots (updateSnapshots: 'none').
set -uo pipefail
# `pwd -W` (Git Bash on Windows) gives D:/… paths that node and Playwright understand; elsewhere plain pwd.
wpwd() { pwd -W 2>/dev/null || pwd; }
QA="$(cd "$(dirname "$0")" && wpwd)"; ROOT="$(cd "$QA/.." && wpwd)"; WEB="$ROOT/src/web"
LOG="$QA/.out/logs"; mkdir -p "$LOG"
# No orphans: after every step and on exit (incl. Ctrl-C), kill whatever still listens on the QA-owned
# ports (4183 dev-e2e, 4184 regression, 4186 lighthouse, 4187 v20-e2e, 18797 qa worker = wrangler/workerd).
QA_PORTS="4183 4184 4186 4187 18797"
freeports() { bash "$QA/scripts/free-ports.sh" $QA_PORTS; }
trap 'freeports >/dev/null' EXIT
VER=$(node -p "require('$WEB/package.json').version")
declare -a NAMES=() RESULTS=() NOTES=()
skip() { [[ ",${SKIP:-}," == *",$1,"* ]]; }
step() { # step <name> <note-extractor> <cmd...>
  local name=$1 extract=$2; shift 2
  if skip "$name"; then NAMES+=("$name"); RESULTS+=(SKIP); NOTES+=("skipped"); printf '%-12s SKIP\n' "$name"; return; fi
  local t0=$SECONDS; "$@" >"$LOG/$name.log" 2>&1; local rc=$?
  freeports >>"$LOG/$name.log" 2>&1
  local note; note=$(eval "$extract" <"$LOG/$name.log" 2>/dev/null | tr '\n' ' ' | cut -c1-110)
  NAMES+=("$name"); RESULTS+=($([ $rc -eq 0 ] && echo PASS || echo FAIL)); NOTES+=("$note ($((SECONDS - t0))s)")
  printf '%-12s %s  %s\n' "$name" "${RESULTS[-1]}" "${NOTES[-1]}"
}
cd "$ROOT"
echo "== 怎么去? release gate $VER · $(git rev-parse --short HEAD) $(git diff --quiet -- src && echo clean || echo DIRTY-src) · $(date -u +%FT%TZ)"

deps() { npm ls --all >/dev/null && git diff --quiet -- package-lock.json && npm ls --prefix "$QA" >/dev/null && echo "lockfile in sync, tree complete"; }
step deps 'tail -1' deps
step typecheck 'grep -c "error TS" || true; echo "TS errors"' npm run typecheck
unit() { npm test; }
step unit "grep -E '^ +Tests ' | awk '{s+=\$2} END {print s \" tests (shared+web+worker)\"}'; grep -E 'failed' | head -2" unit
# AC 8: key parity test (+ `en: typeof zh` and typed t() keys are enforced by typecheck above).
i18n() { (cd "$WEB" && npx vitest run test/present.test.ts -t "AC 8"); }
step i18n "grep -E '^ +Tests ' | head -1" i18n
build() {
  (cd "$WEB" && npx vite build --logLevel warn --outDir "$QA/.out/dist" --emptyOutDir) &&
  (cd "$WEB" && VITE_FLAGS=qa-b npx vite build --logLevel warn --outDir "$QA/.out/dist-b" --emptyOutDir) &&
  bash "$QA/scripts/build-release.sh" "$QA/.out/dist-rel" &&
  node "$QA/scripts/size.mjs" "$QA/.out/dist-rel"
}
step build 'grep -E "^size"' build
step static-pwa 'grep -E "static-pwa (ok|FAIL)" -A3 | head -4' node "$QA/scripts/static-pwa.mjs" "$QA/.out/dist"
# M2 AC 37: device APIs only via the Platform adapter (D-4).
step platform-api 'tail -3' node "$QA/scripts/platform-grep.mjs"
step secrets 'tail -n +1 | head -3' node "$QA/scripts/secret-scan.mjs" "$QA/.out/dist"
# M7 2.0: static source/build checks (AC 1 hex, AC 3 weights, AC 2 Lexend, AC 66 budgets + lazy chunks).
step v20-static 'grep -E "^v20-static|^FAIL" | head -3' node "$QA/scripts/v20-static.mjs" "$QA/.out/dist"
# M7 AC 63: the released 1.3.0 build for the two-build upgrade/downgrade test (cached in qa/.out/dist-13).
step v13-build 'tail -1' bash "$QA/scripts/build-v13.sh"
# Visual baselines are Linux-recorded (Director 2026-11-18): on Windows (Git Bash) with Docker running, the
# dev suite runs inside the Playwright Linux image (qa/scripts/dev-e2e-docker.sh); otherwise on the host.
deve2e() {
  case "$(uname -s)" in
    MINGW*|MSYS*|CYGWIN*) if docker info >/dev/null 2>&1; then bash "$QA/scripts/dev-e2e-docker.sh"; return; fi
      echo "dev-e2e: Docker not available, running on the Windows host (screenshot diffs are expected)";;
  esac
  (cd "$WEB" && npx playwright test -c "$QA/playwright.dev.config.mjs")
}
step dev-e2e "grep -E '^(dev-e2e|dev-e2e-docker:| +[0-9]+ (passed|failed|flaky|skipped))' | sed 's/mcr.microsoft.com.playwright://'" deve2e
# QA-20: Lighthouse judges the median of 3 runs per URL (LH_RUNS overrides).
# M7 2.0 suite (qa/tests/v20): one test per browser-testable AC, parity table, Back, migration, big text, scans,
# the Creative-review Highs (highs.spec.ts) and the ported 1.x regressions that need no Worker.
step v20-e2e "grep -E '^ +[0-9]+ (passed|failed|flaky|skipped)'" bash -c "cd '$QA' && npx playwright test -c playwright.v20.config.ts"
# QA-88: the 1.x qa-e2e suite is retired. The regression checks still relevant (M2 runtime timing, M3 data/alerts,
# M4 share/viewer protocol, M5 SW/offline/privacy, PWA) were ported to qa/tests/v20/regression-*.spec.ts:
# m2, m3 and pwa run inside v20-e2e; m4 and m5 need the real Worker (wrangler dev --local) and run here.
step regression "grep -E '^ +[0-9]+ (passed|failed|flaky|skipped)'" bash -c "cd '$QA' && npx playwright test -c playwright.config.ts"
# QA-93: both on the release build (qa/.out/dist-rel), never the gallery build.
step lighthouse 'grep -E "^(lighthouse|release-check)"' env LH_DIST="$QA/.out/dist-rel" "$QA/scripts/lighthouse.sh"
step artifact 'grep -E "artifact|release-check"' "$QA/scripts/artifact.sh" "$QA/.out/dist-rel" "$VER"

fail=0; for r in "${RESULTS[@]}"; do [ "$r" = PASS ] || fail=1; done
echo "== summary: $(printf '%s\n' "${RESULTS[@]}" | sort | uniq -c | awk '{printf "%s %s  ", $1, $2}')"
if [ $fail -eq 0 ]; then echo "GATE PASS"; else echo "GATE FAIL — failing steps: $(for i in "${!NAMES[@]}"; do [ "${RESULTS[$i]}" = PASS ] || printf '%s ' "${NAMES[$i]}"; done)— logs in qa/.out/logs/"; fi
exit $fail
