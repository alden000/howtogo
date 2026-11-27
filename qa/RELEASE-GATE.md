# 怎么去? release gate (web / PWA)

One command, from the repo root: **`qa/gate.sh`** (≈ 3–4 min). Terse per-step lines, then `GATE PASS` or `GATE FAIL — failing steps: …`.
Logs go to `qa/.out/logs/<step>.log`. QA-only dependencies live in `qa/package.json` (not in the root workspace). Install them once with `npm ci --prefix qa`.

The gate is **read-only for `src/`**:
- Builds go to `qa/.out/dist` (A) and `qa/.out/dist-b` (B = A plus `VITE_FLAGS=qa-b`, used only for the SW-update test).
- Playwright runs with `updateSnapshots: 'none'`, so it compares baselines and never writes them.

`SKIP=lighthouse,qa-e2e qa/gate.sh` skips steps. A skipped step counts as not passed.

## 2.0.0 "Calm and big" (M7): what changes in the gate

Spec: `docs/requirements/M7-2.0-calm-and-big.md` (80 ACs, Must 69). Plan, AC → test map and the DEFERRED (real-device) list: **`qa/reports/2.0-plan.md`**. Selector contract the screen rounds must adopt: **`qa/tests/v20/SELECTORS.md`** (aligned with the frozen `docs/process/2.0-ui-contract.md`).

New / changed steps (all wired into `qa/gate.sh`; order: … `secrets` → **`v20-static`** → **`v13-build`** → `dev-e2e` → `qa-e2e` → **`v20-e2e`** → `lighthouse` → `artifact`):

| Step | What it proves | Pass rule | M7 AC |
|---|---|---|---|
| `build` (unchanged script) | budgets: Home entry ≤ 100 KB, app JS excl. MapLibre ≤ 250 KB, viewer ≤ 60 KB, CSS ≤ 30 KB (gzip) | budget held | 66 |
| **`v20-static`** (`qa/scripts/v20-static.mjs`) | no 1.x hex literal in `src/web/src/styles` (1.x set read from `v1.3.0:tokens.css`, minus brand constants and every STYLE-GUIDE v2.0 hex); no font weight > 600 (CSS + inline); Lexend 400/600 self-hosted, ≤ 20 KB each / ≤ 40 KB total, Atkinson files + `@font-face` gone, exactly one font preload = Lexend 600, no third-party font URL; budgets again + **lazy-chunk rule** (no sign-card / step-card / timeline / answer-card / Other routes / Trip detail / More help / driver / map chunk statically reachable from the Home entry; Home static JS graph ≤ 100 KB gz) | `v20-static ok` | 1, 2, 3, 66 |
| **`v13-build`** (`qa/scripts/build-v13.sh`) | builds tag `v1.3.0` once into `qa/.out/dist-13` (temporary detached worktree under `qa/.out`, removed after) for the two-build upgrade/downgrade test | built or cached | 63 |
| `qa-e2e` | the 1.x QA suites, **ignoring `tests/v20/`** (they run in `v20-e2e`). Their 1.x selectors get ported per AC 78 when the 2.0 screens land; until then a 1.x failure caused only by a renamed or removed 1.x element is logged as "port", not as a 2.0 bug | all pass | 78 |
| **`v20-e2e`** (`qa/playwright.v20.config.ts`, preview on **:4187**, no Worker, every `/api` call stubbed per test) | `qa/tests/v20/*.spec.ts`: one test per browser-testable AC (titles `M7 AC n …`), the parity table (data-driven, tap budgets), Back (browser + in-app) and deep links, migration (1.3.0 seed → 2.0; two-build upgrade with an active trip + downgrade drill), big text 85/100/150/200 % × 360/390 (fold rules, no h-scroll, targets 56/80/96), AAA contrast walk (render.js audit method, light + dark), axe, reduce motion, offline, sign cards incl. the missing-data fixture and "never invent", What's new once | all pass | see plan |
| `lighthouse` | unchanged URLs; CLS rule tightened to **< 0.05** (was ≤). `/routes` (fixture) joins via `LH_PATHS` once round B gives it a seeded demo URL | perf ≥ 90, a11y ≥ 95; LCP ≤ 2.5 s, TBT ≤ 200 ms on `/` | 67, 68 |

2.0 thresholds (on top of the M5 table below): Lexend ≤ 20 KB per weight and ≤ 40 KB total (replaces "Latin font ≤ 30 KB"); targets 56 px every control, **80 px heroes, 96 px call family**, 8 px apart, at 85/100/150/200 % and 360/390; **AAA text contrast ≥ 7 : 1** for every visible text node on every scanned screen in both themes; axe also runs the WCAG 2.2 AA tags; CLS < 0.05 (Lighthouse and the Home/Settings layout-shift e2e).

Expected state before the screen rounds land: `v20-static` and `v20-e2e` FAIL on missing 2.0 UI (each failing e2e says `2.0 UI missing: [data-testid=…]`). The gate can't PASS for 2.0.0 until both are green.

## Checklist

| # | Step (`gate.sh` name) | What it proves | Pass rule | AC |
|---|---|---|---|---|
| 1 | `deps` | `npm ci` equivalent, without touching `node_modules`: `npm ls --all` is clean, `package-lock.json` is unchanged, and the qa tree is complete | exit 0 | – |
| 2 | `typecheck` | `tsc --noEmit` for shared, worker, web and the SW. `en: typeof zh` plus typed `t()` keys make a missing i18n key a type error | 0 errors | 8 |
| 3 | `unit` | vitest for shared, web and worker. Worker tests run in workerd: token renewal and 401 retry, validation, caching keys, log redaction, fixture mode, rate limit | all pass | 15–18, 20, 21, 29, 30, 32 |
| 4 | `i18n` | zh/en key parity and no empty strings (`present.test.ts`, "AC 8") | pass | 8 |
| 5 | `build` | Production build A and B. **M5 AC 3 budgets** (gzip, `src/web/scripts/budget.mjs`): JS that `index.html` loads for Home ≤ 100 KB; all app JS excl. MapLibre and the viewer ≤ 250 KB; family viewer ≤ 60 KB; app CSS (inlined) ≤ 30 KB; MapLibre a separate chunk never referenced by `index.html`. An overrun prints the chunk names and sizes | budget held | 46; M5 3 |
| 6 | `static-pwa` | Manifest: name `怎么去?`, short_name, `start_url` `/`, `scope` `/`, `display: standalone`, colours, 192/512/maskable icons present in dist, only allow-listed keys. SW: placeholders replaced, precache files exist, exactly one shell JS, no MapLibre precached, only `install/activate/fetch/message` listeners, no push/sync/periodicSync/backgroundFetch/showNotification. App APIs are listed against an allow-list (getUserMedia, push, bluetooth fail) | no FAIL lines | 1, 2 |
| 6b | `platform-api` | **M2 AC 37 (D-4).** `scripts/platform-grep.mjs` fails on `navigator.geolocation`, `speechSynthesis`, `navigator.wakeLock`, `navigator.vibrate` or `Notification` in `src/web/src` or `src/shared/src` outside `src/web/src/platform/` (comments stripped), and checks the six haptic names `tick, confirm, attention, getoff, arrive, gentle` | 0 findings | M2 37 |
| 7 | `secrets` | Scans `src/` (excl. node_modules) and `dist/` for JWTs, private keys, AWS/Google keys, Bearer literals, credential assignments with real-looking values, and e-mails outside `example.com` / `howtogo.local`. Also checks `wrangler.toml` has no credentials in `[vars]` (placeholders only) and that no `.dev.vars` / `.env` is tracked. Reviewed test dummies are allow-listed in the script. The `TOKEN_KV` namespace id in `wrangler.toml` is allow-listed by exact value (Director: a KV id is not a secret); any other real-looking id still fails | 0 findings | 14 |
| 8 | `dev-e2e` | Developer suite `src/web/e2e` (52 tests, incl. 36 screenshot baselines) against the **release build served by `vite preview` on :4183** (`QA_DEV_PORT`; 4173 is left to other worktrees on this host) (release-artifact smoke) | all pass | 5–7, 9, 10, 22–28, 35, 36 |
| 9 | `qa-e2e` | QA suite `qa/tests` (preview on :4184, `QA_PORT`; plus the real Worker under `wrangler dev --local --env test` on 127.0.0.1:18797, `QA_WORKER_PORT`, serving the same build, share TTL 40 s, `QA_SHARE_TTL_S`): **`m5.spec.ts`** (M5 hardening, one test per browser-testable AC: fonts/critical path/caching headers, per-leg GPS profile, battery saver Auto/On/Off + 20 s pocket + "never degraded" demo replay normal vs saver, axe on the M5 pages/bars/sheets, keyboard-only flow with focus return, live regions, 320 px × 200 % reflow, reduced motion, the **85 % text option** (first run, Settings, `/setup`, default 100 %, AA cycle skips it, targets ≥ 56 px, first-run step dots in a row), **two-build SW update during an active trip + share** (no bar, no reload; bar after End, one reload), **chunk-failure single reload**, offline active trip, **offline cold start** of the installed app, What's new once, **expired API cache eviction**, privacy page ≤ 400 en words + entry points, About, privacy review on the local Worker (storage keys, cookies, third-party requests, CSP), **install helper by UA** (Android prompt, iOS Safari/Chrome/Edge guide, old/other iOS → Safari, 5 in-app browsers, standalone hidden, not on `/t/`), wrangler.toml, `/api/health`, security headers, `smoke:deploy` and `smoke:live` (BLOCKED = exit 2) against the local Worker, **telemetry payload** (default ON, only `v, code, screen, n`, off = nothing, family page sends nothing, Worker strict schema, `/api/stats` 404), **Delete all my data** (live share stopped first, then localStorage, sessionStorage, Cache Storage, IndexedDB), field-test kit), `m3.spec.ts` (M3 transit smarts, one test per AC — demo mode with the AC 39 scenarios `?scn=bus:…,alerts:…,lifts:…`, live mode with `/api` answered by Playwright for 502/no-fare/request budget, Playwright clock for polling, missed bus, in-trip disruption and recovery; parity matrix zh/en, recents, upgrade, axe on H1 banner/H3/H4/H5/LTA and offer sheets), `m4.spec.ts` (M4 share & safety — senior UI in demo mode with recorded `window.open`/Web Share; **two-browser** live tests app → Worker → family page `/t/:id` incl. paused/help/arrived/ended/expired/not-found, socket-blocked polling, headers/OG/CSP, D-7 help bypass, caregiver setup box round trip; Help/H10/taxi/contacts/delete-all; axe on H7/H8/H9/H10/`/setup`), `m2.spec.ts` (M2 guided trip, one test per AC — demo platform + shared simulator, recording stubs for speech/vibrate/wake lock/Notification/visibility, Playwright clock for the 20 s / 45 s / 10 min / ETA + 2 h rules, entry-point matrix, axe + 200 % on H5/H6/H6b/G1/H11/G2/G3/H12/H9/H10), `ac.spec.ts` (one test per AC), `pwa.spec.ts` (manifest, Chrome installability verdict, offline cold start, two-build SW update) and `matrix.spec.ts` (every screen and sheet × zh/en × light/dark × 100/150/200 % × 390/720/1440: layout, 56 px + 8 px gap, labels + testids, axe WCAG 2.1 AA, attribution) | all pass | 1–13, 19–28, 31, 33–44, 47; M3 + M4 (see `qa/reports/0.3.0-m34.md`) |
| 10 | `lighthouse` | Lighthouse 12 mobile (simulated slow 4G, 4× CPU) on `/`, `/about`, `/settings`, `/t/<id>` (release build; `LH_PATHS` overrides; `/privacy` and `/route` join in the M5 UI round). Medians of 3. HTML and JSON reports go to `qa/.out/lighthouse/` | **M5 AC 1/2:** perf ≥ 90, a11y ≥ 95, best practices ≥ 90, SEO ≥ 90 (not judged on `/t/*`: noindex by design); LCP ≤ 2.5 s and TBT ≤ 200 ms on `/`; CLS ≤ 0.05 everywhere | 45; M5 1, 2 |
| 11 | `artifact` | A deterministic zip of `dist/` with its SHA-256: `qa/reports/howtogo-web-<ver>-dist.zip` + `.sha256`. The zip itself is git-ignored | written | – |

### Thresholds (M5, 1.0)

| What | Threshold | Where |
|---|---|---|
| Lighthouse performance | ≥ 90, median of 3, mobile preset, `/`, `/about`, `/settings`, `/t/<id>` (+ `/privacy`, `/route` via `LH_PATHS`) | step 10 (AC 1) |
| Lighthouse accessibility | ≥ 95 | step 10 |
| Lighthouse best practices / SEO | ≥ 90 / ≥ 90 (SEO not judged on `/t/*`, noindex by design, Director 2026-11-18) | step 10 |
| LCP / TBT on `/` cold | ≤ 2.5 s / ≤ 200 ms (median of 3) | step 10 (AC 2) |
| CLS | ≤ 0.05 on every gated URL | step 10 (AC 2) |
| Home entry JS | ≤ 100 KB gz (Director: stays 100) | step 5 (AC 3) |
| All app JS excl. MapLibre | ≤ 250 KB gz (ROADMAP ceiling 300) | step 5 |
| Family viewer entry | ≤ 60 KB gz | step 5 |
| App CSS | ≤ 30 KB gz | step 5 |
| MapLibre | separate lazy chunk, not precached, not referenced by `index.html` | steps 5, 6, 9 |
| Latin font | ≤ 30 KB, `font-display: swap`; no CJK web font | step 9 `m5.spec.ts` AC 4 |
| Privacy page | ≤ 400 words (en, all visible text except footer and Open link); zh ≤ 700 Han characters (QA cap; the dev unit test caps the notice body at 600) | step 9 AC 22 |
| Touch targets | ≥ 56 px with 8 px gap, also at 85 % and 200 % text and at 320 px | step 9 (matrix, m5) |
| axe | 0 WCAG 2.1 AA violations | step 9 |
| `smoke:deploy` | every check PASS (local Worker in step 9; preview/production after each deploy) | step 9 AC 33 |
| `smoke:live` | PASS required for the `v1.0.0` tag; BLOCKED (exit 2) holds the tag (OQ9). PASS = live OneMap + bus arrival; with `lta: proxy`, alerts/lifts `SKIP not_configured` are WARN, not FAIL (QA-55 ruling). Deferred until the owner's secrets | manual (AC 35/36) |

### Substitutions (documented)
- **Lighthouse "PWA installable".** Lighthouse ≥ 12 removed the PWA category, so `pwa.spec.ts` replaces it with:
  - Chrome's own verdict, `Page.getInstallabilityErrors` over CDP, which must be empty;
  - manifest fetch and field checks;
  - SW registration and control;
  - an offline cold start in a new tab, plus an offline deep path.

  Note: current Chrome has relaxed install criteria and reports no error even without icons. Step 6 enforces the icons.
- **"Install prompt shown"** (AC 3) can't be observed headless. It is deferred to the real-device pass.
- **Two-build SW update** (AC 4). A tiny static server inside `pwa.spec.ts` switches its root from dist A to dist B on one origin.
- **150 % × 200 % browser zoom** (AC 9) is emulated as 150 % app text at half the CSS viewport (1440 → 720 × 450). The 390 px phone is checked at 200 % app text (`xxlarge`).
- **Fault states** (error, 429, no route, outside SG) need a fault switch, and the mock API has none. The tests run the app in **live mode** with `/api/*` answered by Playwright, using the shared fixtures for good answers.

- **Two-browser share tests** (M4) use the documented test Worker (`wrangler dev --local --env test`, M4 OQ6), started by `qa/playwright.config.ts`. It runs locally in workerd and never talks to Cloudflare (`WRANGLER_SEND_METRICS=false`); state goes to `qa/.out/wrangler-state`. Each test context sends its own RFC 5737 test IP in `CF-Connecting-IP` so the Worker's per-IP limits (10 share creates/h) apply per test.

### Not covered by the gate (manual / deferred)
- Live OneMap and LTA: `npm run smoke:live` needs the owner's credentials, and the Worker is not deployed.
- Real devices: an Android Chrome install (prompt, icon, standalone, Back gesture) and iOS Safari (Add to Home Screen, standalone, safe areas). Also VoiceOver and TalkBack passes on Home → Route detail (deferred to M5 if no device).
- Cloudflare Pages HTTPS and headers (AC 1, first half). This needs the preview deploy.

### Rules
- Never run Playwright with `--update-snapshots` in the gate. Baselines change only in a Developer round, and Creative reviews them.
- A new manifest key, SW event or permission-bearing API needs Director approval plus an allow-list edit in `scripts/static-pwa.mjs`.
- A new secret-scan allow-list entry needs QA review (the comment in `scripts/secret-scan.mjs`).
