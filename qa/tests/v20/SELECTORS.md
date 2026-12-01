# 2.0 test selectors: the contract between screen rounds A/B/C and the QA gate

QA · 2026-11-27 · for M7 (`docs/requirements/M7-2.0-calm-and-big.md`), STYLE-GUIDE v2.0 and `docs/process/2.0-ui-contract.md` (frozen foundation).

The QA suite `qa/tests/v20/*.spec.ts` finds 2.0 screens **only** through the names below, plus the exact zh/en copy from STYLE-GUIDE v2.0 (role/label queries for heroes and titles). Developers: put these `data-testid`s on the element described. If a name already exists in 1.x and is listed as **kept**, keep it on the 2.0 element that does the same job. If you can't (for example a frame merges two controls), tell QA in your dev-log entry; don't silently rename.

Rules:
- One testid = one job. Indexed ids count from 0 in on-screen order (`place-row-0` is the first place under 常去的地方, never 回家).
- Put the testid on the **target itself** (the `<button>`/`<a>`), not a wrapper, so size and fold checks measure the real target.
- Screens: the outermost element of each screen carries `data-screen="{frame}"` (the STYLE-GUIDE frame name: `H1`, `H2-listen`, `H2-voice`, `H2-list`, `H3`, `H3a`, `H5`, `H6`, `H6b`, `H12`, `M`, `H10`, `H10w`, `S`, `S-size`, `F1-lang`, …). Back tests use it.
- Sheets use kit `<Sheet id>` → `sheet-{id}`, close `sheet-close` (UI contract §4). The ids below are the `id` to pass.
- Big-text: `html[data-text-size=xlarge|xxlarge]` (contract §3). Tests set text size through `howtogo.settings.textSize` (`small|standard|large|xlarge|xxlarge`).
- Disabled controls use `aria-disabled="true"` and a second line `需要网络` / `Needs internet` (never greyed below AAA).
- From the UI contract (already built, **frozen**): `back`, `bar-help`, `end`, `stepcard` (the shared StepCard; `stepfull` is gone since the 2.0 integration), `again`, `prev`, `next`, `pocket`, `signcard` + `data-kind`, `timeline`, `answer-yes`, `answer-no`, `answer-more`, `banner`, `compass`, `sheet-{id}`, `sheet-close`.

## Shared / every screen
| testid | Element | Notes |
|---|---|---|
| `back` | ‹ 返回 in the top bar | contract |
| `bar-help` | 帮忙 ink pill (top bar; top-left in guidance) | contract; Home too (was `nav-help`) |
| `live` | polite live region (kept) | |
| `live-assertive` | assertive live region (get-off) | |
| `toast-{id}` | toasts (kept) | |
| `banner` | one-sentence banner (contract) + `data-kind="offline|disruption|update|helponly|killed|reroute|sample"` | |

## Home (H1), round A
| testid | Element | Copy (zh / en) |
|---|---|---|
| `greeting` | greeting, the screen's `h1` (kept) | 早上好，林阿姨 · 星期三 |
| `home-voice` | voice hero button; `data-state="idle|offline"` | 按这里，说你要去哪里 / Tap here and say where you want to go; SR 说出要去的地方 |
| `home-type` | 打字找地方 button; `data-hero="1"` when it is the hero (no STT) | 打字找地方 / Type a place; no-STT hero 按这里，打出地方名字 |
| `go-home` | 回家 row (kept) | 回家 / Take me home |
| `set-your-home` | 设好你的家 row when no Home (kept) | |
| `place-row-{i}` | one 常去的地方 row (tap → route; long-press → place menu) | |
| `place-edit-{i}` | explicit 改 / Edit button on the row (SR + no long-press) | |
| `home-place-add` | + 加一个地方 row (< 6 places) | |
| `home-edit-places` | 改常去的地方 quiet button | |
| `nav-settings` | 我 / Me (SR 设置) (kept) | |
| `home-recent-{i}` | recent destination row (AC 14) | |
| `continue-trip` | continue-trip card (kept) | Ruling: `/` with a live trip opens guidance directly (no card tap) |
| `recent-trips`, `recent-trip-{i}`, `rtrip-remove-{i}` | recent trips + remove (kept) | |
| `from-line` | "📍 你在 … 附近 · 换" | |
| `disruption`, `offline-notice`, `install-card`, `update-banner`, `home-nudge`, `iab-bar` | kept 1.x ids on the restyled notes | |
| `sheet-placemenu` | long-press menu: `pm-rename`, `pm-address`, `pm-remove`, `pm-cancel` | 改名字 / 换地址 / 删掉这个地方 / 不用了 |
| `sheet-mic-how` | denied-once "how to allow the mic" sheet | |

## Search (H2), round A
| testid | Element |
|---|---|
| `search-listening` | listening screen (kept); `data-reduced="1"` static ring when reduced motion |
| `search-partial` | live partial transcript (kept) |
| `search-stop` | 停止 (kept), 56 px |
| `search-type-instead` | 打字找 |
| `voice-error` | state panel, `data-kind="nohear|nomatch|nomic|offline"`; buttons `search-say-again` (kept), `search-type-instead` |
| `search-heard` | 你要找：“…” (2.0.6; was 你说); `search-change` 改 |
| `confirm-title` | 是这里吗？ / 你是不是要找这个？ — the `h1` |
| `answer-card` | the one shared answer card (`ui/AnswerCard`, `.answer`, role=group); Search renders it |
| `answer-yes` / `answer-no` / `answer-more` | 对，去这里 · 不是，看下一个 · 还有 N 个差不多的地方 (contract) |
| `search-count` | count line (还有 {n} 个… / 这是最后一个了) |
| `voice-end` | "没有别的了" panel: `voice-end-again` 再说一次 · `voice-end-all` 看全部 {n} 个 · `search-type-instead` |
| `search-input` | the field (kept), `search-mic` mic button (kept), `search-clear` |
| `search-results` | the list (kept); rows `search-result-{i}` (kept), each holds a `.pl` plate |
| `search-recent` | 最近去过 section (kept) |
| `search-more` | 再看 N 个 (if the frame keeps it; STYLE-GUIDE lets the list scroll) |
| `search-didyoumean` | did-you-mean header/section (kept) |
| `search-assist` | 换个说法再找找… line (kept) |
| `search-offline` | offline one-line panel |
| `state-none` | no-result panel (contract `state-{id}`); actions `none-say`, `none-type`, `none-postal`, `none-family` |
| `postal-input` | 6-digit postal field (inputmode=numeric) |

## Routes (H3, H3a, H3b, Trip detail), round B
| testid | Element |
|---|---|
| `routes-title` | 去 {plate} title (kept id), `h1` |
| `route-card` | the `.way` card; `route-duration` (25 分钟), `route-why` (大约 11:56 到 · 走路最少的路), `timeline` (contract) |
| `go-this-way` | 就走这条 hero |
| `routes-other` | 看看别的路 (kept id) |
| `routes-from` | 从 … · 换 (kept); `routes-more` 更多; `routes-swap` (kept); `add-stop` (kept); `route-prefs` 路线选项 (kept); `routes-tell-family`; `routes-map` |
| `drop-note` | "东西线有延误，所以没选它" sentence in the card |
| `note-only-one` | only-one-way note (kept); `routes-show-walk` (kept); `routes-retry` (kept); `routes-taxi` (no route) |
| `other-routes` | H3a screen; cards `other-route-{i}`; buttons `other-go-{i}` (走这条) |
| `pref-least_walk`, `pref-fewest_transfers`, `pref-fastest` | preference radios (H3a/H3b/S-route) |
| `access-line` | wheelchair / lift-friendly status line |
| `trip-detail` | Trip detail screen (if kept); `see-whole-trip` 看全程; `start-guide` 开始 (kept); `arrchip` (kept); `fare` (kept); `share-before` (kept) |

## Guidance (H5, H6, H6b, H11, H12, G1, M), round B
| testid | Element |
|---|---|
| `stepcard` | the one shared step card (`ui/StepCard`), `data-kind` = step kind — **always set**; inside: `step-no`, `instr`, `step-distance` |
| `step-no` | 第 1 步，共 4 步 (tap → all steps) |
| `instr` | the instruction |
| `step-distance` | 还有 120 米 · 2 分钟 / 还有 4 站 |
| `signcard` | sign card (contract), `data-kind="pole|exit|platform|change|dest"`, `role=img`, `aria-label` sentence; inside: `sign-name`, `sign-code`, `sign-service` (one per chip, `data-lit="1"` on hers), `sign-more` (+N 辆), `sign-road`, `sign-exit`, `sign-zh`, `sign-en`, `sign-line` (one per line chip) |
| `again`, `prev`, `next`, `pocket` | contract |
| `im-on`, `got-off` | 我上车了 / 我下车了 (kept) |
| `arrival-line` | 139 号 · 4 分钟 · 实时; `bus-check` 上车前看清楚：139 |
| `stops-left` | ride countdown (kept); `next-stop` |
| `end` | 结束 (contract); End sheet `sheet-endtrip`, `end-trip-no` 继续行程 (kept), `end-trip-yes` (kept) |
| `guide-mute` | voice toggle (kept) |
| `show-map` | 看地图 row; map screen `map-view`, `map-close` 关上地图, `map-follow` (kept), `map-credit` |
| `all-steps-btn`, `sheet-allsteps` | 全程 (kept id for the button) |
| `share-pill` (kept), `guide-family` | 家人 share entry, labelled |
| `trip-note` | trip note inside the card (kept); `reroute-banner` (kept) |
| `getoff-next`, `getoff-now` | H6 / H6b (kept); `getoff-ack`, `getoff-now-ack` 知道了 (kept); `getoff-sign` sign inside (kept) |
| `arrived` | H12 screen (kept); `arrived-title`, `arrived-plate`, `well-done` 你做得很好, `arrived-done` 完成, `route-home` 回家的路 (kept), `arrived-tell` (kept) |
| `pocket-view` | G1 (1.x id `pocket` is now the step-card button, contract) |

## Help (H9, H9m, 995, H10, H10w), Share, Viewer, round C
| testid | Element |
|---|---|
| `sheet-help` | Help sheet; `help-call` 打给{fam} (96 px), `help-add` 加一个家人的电话, `help-driver`, `help-where`, `help-more` 更多帮忙, `help-995` |
| `sheet-morehelp` | More help: `help-reroute`, `help-home`, `help-share-loc`, `help-call-other`, `help-allsteps`, `taxi`, `taxi-grab`, `taxi-cdg`, `send-my-location` (kept ids) |
| `sheet-995` | 995 confirm: `call-995` (kept), `no-995` (kept) |
| `driver-card` | H10 (kept); `driver-name`, `driver-addr`, `driver-postal`, `driver-zh`, `driver-close`, `driver-switch-dest`, `driver-switch-home`, `driver-switch-here`, `driver-rotate` |
| `where-screen` | H10w; `where-addr`, `where-coords`, `where-driver`, `where-send` |
| `sheet-share` | P1; `share-contact-{i}` (kept), `share-send` (kept, WhatsApp hero), `share-sms`, `share-other`, `share-link` (kept), `share-someone` (kept), `share-stop` (kept) |
| viewer `/t/:id` | `viewer-status` (kept, h1 sentence), `viewer-eta`, `viewer-stops`, `viewer-call`, `viewer-ends`, `viewer-state` (kept) with `data-state` |

## Settings, first run, pages, round C
| testid | Element |
|---|---|
| `settings` | S home; rows `setting-row-me|places|family|size|lang|colour|sound|route|more|privacy|about` |
| `settings-{page}` | each subpage screen (`settings-size`, `settings-more`, …) |
| `size-bigger`, `size-smaller`, `size-now`, `size-opt-85|100|125|150|200` | S-size (and F1-size: `fr-bigger`, `fr-smaller`, `fr-size-now`) |
| `theme-auto|light|dark`, `motion-auto|less|normal` | S-colour, S-more 画面动作 |
| `voice-switch`, `test-voice` (kept), `haptics-switch` | S-sound |
| `wheelchair-switch`, `lift-switch`, `concession-switch` | S-route |
| `clear-recent` (kept), `delete-all`, `battery-row`, `errors-switch`, `install-row`, `report-row`, `getapp-row` | S-more (`getapp-row` last) |
| `whatsnew-row` | 关于 → What's new 2.0 |
| `fr-step` | 第 n 步，共 4 步; `fr-skip`, `fr-next`, `fr-lang-zh|en`, `fr-name`, `fr-home-search|here|later` (kept) |
| `sheet-whatsnew` | What's new 2.0; `whatsnew-ok` 知道了 (kept) |
| `not-found` | X1; `not-found-home` 回到首页 |
| `about-version`, `about-stops-asof` | L2 (version kept) |

## Test hooks the build must keep
- `window.__hooks` / `__howtogoLog` (1.x QA hooks) incl. `alert:next`, `alert:now`, `trip:arrived`, `cue:boarded`.
- `?demo=1` fake platform + `?scn=…` mock scenarios; new scenario **`stops:none`** (mock `/api/stops` returns `{asOf:null,stops:[]}`) and **`stops:full`** (default).
- Live mode reads `/api/stops` once per chosen route and keeps it in `trip.v1.signs` (AC 44).
