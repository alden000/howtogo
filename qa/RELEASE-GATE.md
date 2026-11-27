# 怎么去? release gate (web / PWA)

One command, from the repo root: **`qa/gate.sh`** (≈ 3–4 min). Terse per-step lines, then `GATE PASS` or `GATE FAIL — failing steps: …`.
Logs go to `qa/.out/logs/<step>.log`. QA-only dependencies live in `qa/package.json` (not in the root workspace). Install them once with `npm ci --prefix qa`.

The gate is **read-only for `src/`**:
- Builds go to `qa/.out/dist` (A) and `qa/.out/dist-b` (B = A plus `VITE_FLAGS=qa-b`, used only for the SW-update test).
- Playwright runs with `updateSnapshots: 'none'`, so it compares baselines and never writes them.

`SKIP=lighthouse,regression qa/gate.sh` skips steps. A skipped step counts as not passed.

## 2.0.0 "Calm and big" (M7): what changes in the gate

Spec: `docs/requirements/M7-2.0-calm-and-big.md` (80 ACs, Must 69). Plan, AC → test map and the DEFERRED (real-device) list: **`qa/reports/2.0-plan.md`**. Selector contract the screen rounds must adopt: **`qa/tests/v20/SELECTORS.md`** (aligned with the frozen `docs/process/2.0-ui-contract.md`).

New / changed steps (all wired into `qa/gate.sh`; order: … `secrets` → **`v20-static`** → **`v13-build`** → `dev-e2e` → **`v20-e2e`** → **`regression`** → `lighthouse` → `artifact`):

| Step | What it proves | Pass rule | M7 AC |
|---|---|---|---|
| `build` (unchanged script) | budgets: Home entry ≤ 100 KB, app JS excl. MapLibre ≤ 250 KB, viewer ≤ 60 KB, CSS ≤ 30 KB (gzip) | budget held | 66 |
| **`v20-static`** (`qa/scripts/v20-static.mjs`) | no 1.x hex literal in `src/web/src/styles` (1.x set read from `v1.3.0:tokens.css`, minus brand constants and every STYLE-GUIDE v2.0 hex); no font weight > 600 (CSS + inline); Lexend 400/600 self-hosted, ≤ 20 KB each / ≤ 40 KB total, Atkinson files + `@font-face` gone, exactly one font preload = Lexend 600, no third-party font URL; budgets again + **lazy-chunk rule** (no sign-card / step-card / timeline / answer-card / Other routes / Trip detail / More help / driver / map chunk statically reachable from the Home entry; Home static JS graph ≤ 100 KB gz) | `v20-static ok` | 1, 2, 3, 66 |
| **`v13-build`** (`qa/scripts/build-v13.sh`) | builds tag `v1.3.0` once into `qa/.out/dist-13` (temporary detached worktree under `qa/.out`, removed after) for the two-build upgrade/downgrade test | built or cached | 63 |
| ~~`qa-e2e`~~ | **Retired in 2.0 (QA-88).** The 1.x suites (`ac, m2, m2-smoke, m3, m4, m5, matrix, pwa, recheck, v11, v12, v121, v13`) were deleted: their screens no longer exist. What is still relevant was ported to 2.0 selectors as `qa/tests/v20/regression-*.spec.ts` (next rows). 1.x helpers `qa/tests/helpers.ts` and `m2helpers.ts` stay (hooks + recording stubs) | – | 78 |
| **`v20-e2e`** (`qa/playwright.v20.config.ts`, preview on **:4187**, no Worker, every `/api` call stubbed per test) | `qa/tests/v20/*.spec.ts`: one test per browser-testable AC (titles `M7 AC n …`), the parity table (data-driven, tap budgets), Back (browser + in-app) and deep links, migration (1.3.0 seed → 2.0; two-build upgrade with an active trip + downgrade drill), big text 85/100/150/200 % × 360/390 (fold rules, no h-scroll, targets 56/80/96), AAA contrast walk (render.js audit method, light + dark), axe, reduce motion, offline, sign cards incl. the missing-data fixture and "never invent", What's new once. **2.0 fix round:** `highs.spec.ts` (Creative review Highs H-1…H-4 at 360×740 and 390×844, 200 %, zh, light + dark: H12 告诉{家人}我到了 inside its button; H6 知道了 above the fold and 下车 never split; H6b 知道了 above the fold and the sign plate ≥ 3 : 1 on the takeover, also at 100 %; H5 wait 我上车了 + 再说一遍 above the fold; no text overflow) and the ported 1.x regressions that need no Worker: `regression-m2` (H6 → H6b order, 2.2 s second line, one 20 s escalation, stops left never counts up, bad / out-of-order fixes, mute + 再说一遍, wake lock, stale / 24 h resume, change-only privacy-safe hooks), `regression-m3` (arrival chip estimated / freshness / no data / 502, 20 s polling only while visible, alerts cache + offline) and `regression-pwa` (installability verdict, shell precache + offline cold start, in-2.0 SW update A → B). Voices and clock are pinned for every test by the shared `src/web/e2e/stable.ts` (QA-87) | all pass | see plan |
| **`regression`** (`qa/playwright.config.ts`, preview on **:4184** + the real Worker `wrangler dev --local --env test` on 127.0.0.1:18797, share TTL 40 s) | the ported 1.x checks that need the Worker: `regression-m4` (share / viewer protocol: `/t/:id` headers, OG, no SW / cookies / third parties; socket-blocked polling; signal lost + not found; help bypass of the 3 s limit; expiry; 51st viewer; text-only inputs; viewer states waiting → walk → bus → help → arrived → ended) and `regression-m5` (chunk failure = one reload; expired API cache never served offline; offline active trip with the SW; security headers; Delete all my data incl. the live share) | all pass | 78; M4, M5 |
| `lighthouse` | unchanged URLs; CLS rule tightened to **< 0.05** (was ≤). `/routes` (fixture) joins via `LH_PATHS` once round B gives it a seeded demo URL | perf ≥ 90, a11y ≥ 95; LCP ≤ 2.5 s, TBT ≤ 200 ms on `/` | 67, 68 |

2.0 thresholds (on top of the M5 table below): Lexend ≤ 20 KB per weight and ≤ 40 KB total (replaces "Latin font ≤ 30 KB"); targets 56 px every control, **80 px heroes, 96 px call family**, 8 px apart, at 85/100/150/200 % and 360/390; **AAA text contrast ≥ 7 : 1** for every visible text node on every scanned screen in both themes; axe also runs the WCAG 2.2 AA tags; CLS < 0.05 (Lighthouse and the Home/Settings layout-shift e2e).

**Runtime (QA-88 target ≤ 30 min, 4-core host, quiet):** about 22–26 min in total. The biggest steps are `dev-e2e` in Docker (≈ 8–10 min), `v20-e2e` (≈ 4–6 min at 4 workers; the 2.0.0-rc.1 run took 3.6 min plus about 1.5 min for the new specs), `regression` (≈ 1.5 min, of which 45 s is the share-expiry wait), `lighthouse` (≈ 4 min) and the build steps (≈ 3 min). The heavy-run lock allows 25 min per hold, so if the host is loaded, run `SKIP=lighthouse` first and Lighthouse in a second hold (`qa/scripts/lighthouse.sh`).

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
| 9 | `regression` (was `qa-e2e`) | 2.0: the ported 1.x regression checks that need the real Worker (`qa/tests/v20/regression-m4|m5.spec.ts`, preview :4184 + `wrangler dev --local --env test` on 127.0.0.1:18797, share TTL 40 s). The 1.x suites this row used to list were retired with the 1.x screens (QA-88); the other ported checks run in `v20-e2e`. See the 2.0 table above | all pass | 78; M2–M5 (ported subset) |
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
- **Screen reader (2.0, M7 AC 75):** the owner runs `qa/manual/screen-reader-2.0.md` on TalkBack and VoiceOver (it replaces the 1.x `screen-reader.md`). The same file records the expected `/api/stops` answer for the post-deploy check (AC 80) until `smoke:deploy` checks it.
- **Not ported (QA-88):** the 1.x per-screen matrix (`matrix.spec.ts`), keyboard-only flow, 85 % text, install card by user agent, telemetry, caregiver `/setup` box, field-test kit files and `smoke:live` were not ported. 2.0 covers the matrix, keyboard and big-text rules in `v20-e2e` (foundation-a11y, bigtext, parity). The others are unchanged 1.x code with Worker / unit tests. QA-72 (driver-card postal back-fill) and QA-73 (use where I am now) still have only worker and unit tests.
- Live OneMap and LTA: `npm run smoke:live` needs the owner's credentials, and the Worker is not deployed.
- Real devices: an Android Chrome install (prompt, icon, standalone, Back gesture) and iOS Safari (Add to Home Screen, standalone, safe areas). Also VoiceOver and TalkBack passes on Home → Route detail (deferred to M5 if no device).
- Cloudflare Pages HTTPS and headers (AC 1, first half). This needs the preview deploy.

### Rules
- Never run Playwright with `--update-snapshots` in the gate. Baselines change only in a Developer round, and Creative reviews them.
- A new manifest key, SW event or permission-bearing API needs Director approval plus an allow-list edit in `scripts/static-pwa.mjs`.
- A new secret-scan allow-list entry needs QA review (the comment in `scripts/secret-scan.mjs`).
