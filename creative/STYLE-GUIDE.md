# 怎么去? — Style guide v2.0 "Calm and big"

**Source of truth for the 2.0 build.** Build strictly to these tokens, components and frames. No raw values outside §1, no improvised UI, no copy that is not here. New tokens, icons or components need Director approval (§9).

- **Direction:** B "Calm and big" (owner pick, 2026-11-27), with the owner's defaults: voice search shows **one place at a time** ("是这里吗？"); typed search shows a **3-row list**; every place name uses C's **bilingual place plate**; the 去 seal and saffron stay; **Lexend** (OFL) is self-hosted. Release 2.0 is web first: no new APK in 2.0. Native-only frames (A, B, C, N) are restyled here so the next APK can adopt them; their copy is unchanged.
- **Rationale:** `docs/02-creative-direction.md` v2.0. **Audit it answers:** `creative/redesign/audit/AUDIT.md`. **Prototype:** `creative/redesign/v2/prototype/index.html` (flags `?s=<frame>&theme=dark&ts=2&lang=en`). **Build notes:** `creative/redesign/v2/BUILD-NOTES.md`.
- **History:** v1.0–v1.7 are kept verbatim in `creative/archive/STYLE-GUIDE-v1.7.md` ("archive §x"). Where a 2.0 frame says **"copy: archive §x"**, those strings are final and unchanged in 2.0; only the layout changes. Everything not marked that way is new or changed copy, and it is written out here.

**How to read a frame.** Each frame lists: purpose · layout top to bottom · copy (zh / en) · states · big-text behaviour (100 % → 150/200 %) · SR (screen-reader) labels · **Back →** target · baselines. `{x}` = variable. "Hero" = the one 80 px action. Copy in **bold** is the visible label.

---

## 0. Brand constants (unchanged)

- **Logo:** the 去 seal, archive §0 (geometry, files, clear space, `creative/logo/build.js`). Seal `#9A3412` with glyph `#FBF5EC` and the saffron dot `#FFD23F`, the same in both themes (it is a solid object, not a token). 2.0 does **not** recolour the seal to the new primary: the seal is the brand mark, the primary is a UI colour.
- **Saffron `#FFD23F`** keeps its three jobs: the destination, "get off", and "this one" (her bus number on a sign card, the postal code on the driver card, the "tap here" ring in drawn pictures). It never decorates.
- **Launcher icon, splash, notification icon:** archive §6h.1, unchanged.

## 1. Tokens

All tokens live in `src/web/src/styles/tokens.css` (BUILD-NOTES §1). Names keep the 1.x `c-*` scheme where the meaning is unchanged, so most components only need new values.

### 1.1 Colour (light / dark), contrast computed (WCAG 2.x)

| Token | Light | Dark | Use |
|---|---|---|---|
| `c-canvas` | `#F6F2EA` | `#161412` | App background ("rice paper") |
| `c-surface` | `#FFFFFF` | `#211E1A` | Cards, sheets, rows, secondary buttons |
| `c-surface-2` | `#EDE6DA` | `#2B2722` | Quiet panels, trip notes, heard line, skeletons |
| `c-line` | `#D8CFC2` | `#3E3832` | Borders, timeline rail (decorative, never text) |
| `c-ink` | `#23201B` | `#F2ECE3` | Text |
| `c-ink-2` | `#4D463E` | `#CFC6BA` | Secondary text |
| `c-ink-inv` | `#F6F2EA` | `#161412` | Text on `c-ink` (bus number badge, ink buttons) |
| `c-primary` | `#7C3A26` | `#F0A585` | Hero buttons, voice hero, links ("tea clay") |
| `c-on-primary` | `#FFFFFF` | `#23201B` | Text on primary |
| `c-primary-soft` / `c-on-primary-soft` | `#F3E2D8` / `#5E2A19` | `#3A251C` / `#F7D6C6` | Icon discs, wait-step tint, avatars |
| `c-jade` / `c-on-jade` | `#2E5E52` / `#FFFFFF` | `#86CDB7` / `#10201B` | Family, call, share, "done" |
| `c-jade-soft` / `c-on-jade-soft` | `#DCEBE4` / `#173F35` | `#173029` / `#C9EDE0` | Sharing pill, "all set" boxes, clinic disc |
| `c-walk` / `c-on-walk` | `#E3ECE4` / `#1F2B24` | `#1D2822` / `#DDEBE1` | Walk and transfer step tint ("sage") |
| `c-ride` / `c-on-ride` | `#E2E9F1` / `#1C2633` | `#1C2430` / `#DCE6F2` | Ride step tint ("sky"), family disc |
| `c-saffron` / `c-on-saffron` | `#FFD23F` / `#23201B` | same | Destination, get-off, "this one" |
| `c-saffron-soft` / `c-on-saffron-soft` | `#FFF0C2` / `#3B2F00` | `#3A3112` / `#FCEBB0` | Disruption disc, help-only note, sample-mode note, market disc |
| `c-danger` / `c-on-danger` | `#931216` / `#FFFFFF` | `#FF9C93` / `#23201B` | **995 only** (outline text; fill only on the 995 confirm button) |
| `c-scrim` | `rgba(35,32,27,.5)` | `rgba(0,0,0,.7)` | Behind sheets |
| `c-focus` | = `c-ink` | = `c-ink` | 3 px ring, 3 px offset |
| `c-pocket` | `#000000` | `#000000` | Pocket view only |

Removed from 1.x: `c-primary-text` (2.0 links use `c-primary`, 7.55 : 1 on canvas), the `tint-*`/`ink-*` tile pairs (place discs now reuse soft pairs: Home `primary-soft`, clinic `jade-soft`, market `saffron-soft`, family `ride`, other `surface-2`).

**Text pairs (all AAA ≥ 7 : 1):**

| Text on background | Light | Dark |
|---|---|---|
| `ink` on `canvas` / `surface` / `surface-2` | 14.54 / 16.23 / 13.09 | 15.65 / 14.13 / 12.63 |
| `ink-2` on `canvas` / `surface` / `surface-2` | 8.32 / 9.29 / 7.49 | 10.88 / 9.83 / 8.78 |
| `primary` (link) on `canvas` / `surface` | 7.55 / 8.43 | 9.12 / 8.24 |
| `on-primary` on `primary` | 8.43 | 8.06 |
| `on-primary-soft` on `primary-soft` · `ink` on `primary-soft` | 9.16 · 12.89 | 10.53 · 12.24 |
| `on-jade` on `jade` | 7.40 | 9.18 |
| `on-jade-soft` on `jade-soft` | 9.48 | 11.18 |
| `on-walk` on `walk` · `ink-2` on `walk` | 12.16 · 7.69 | 12.36 · 9.02 |
| `on-ride` on `ride` · `ink-2` on `ride` | 12.48 · 7.59 | 12.38 · 9.25 |
| `on-saffron` on `saffron` | 11.24 | 11.24 |
| `on-saffron-soft` on `saffron-soft` · `ink` on `saffron-soft` | 11.61 · 14.29 | 10.84 · 10.98 |
| `danger` on `canvas` / `surface` · `on-danger` on `danger` | 8.04 / 8.98 · 8.98 | 9.12 / 8.24 · 8.06 |
| Sign-card paper `#F6F2EA` on sign ink `#23201B` · saffron on sign ink | 14.54 · 11.24 | same (sign cards do not theme) |
| Pocket: dark `ink-2` on black · dark `primary` glyph on black | 12.44 · 10.43 | — |

Rules: **`c-primary` is text only on `c-canvas` or `c-surface`** (on `c-surface-2` it is 6.80 : 1 in light, on `c-walk` 6.98): on quiet panels a link is `c-ink` 600, underlined (e.g. the heard line's **改一改**). **`c-jade` is never text on `c-canvas` in light** (6.62 : 1). Jade text sits on `c-surface` (7.40) or uses `on-jade-soft`. The rendered-text audit (`tools/render.js audit`, BUILD-NOTES §6) checks every visible text node against its real background.

**Transit line colours** (official, never colour-only): archive §1.1 table, unchanged. The **line tag** = 10 px colour stripe + code in `c-ink` on `c-surface`, 2 px `c-line` border, `r-xs`. **Bus number badge** (`.busno`) = `c-ink` block, `c-ink-inv` number, 600, `r-s`.

**Map tokens** (`m-*`): archive §1.1, unchanged (OneMap Default/Night tiles carry the look; overlays unchanged). The travelled line and the saffron destination dot are unchanged.

### 1.2 Type

- **Faces.** `--font: "Lexend", <device CJK>, system-ui, sans-serif` where device CJK = `"PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", "Noto Sans SC", "Source Han Sans SC", "Microsoft YaHei"`.
  - **Lexend 400 and 600**, self-hosted woff2, Latin subset (Basic Latin + Latin-1 + `– — ‘ ’ “ ” • … € ₹ ·` and tabular figures), `font-display: swap`, 600 preloaded. Files: `src/web/src/fonts/lexend-latin-400-normal.woff2`, `lexend-latin-600-normal.woff2` + `OFL-Lexend.txt`, taken from the npm package `@fontsource/lexend` (as Atkinson came from `@fontsource`). No third-party font request anywhere, including the viewer, `/setup`, `/privacy` and `/android`.
  - **CJK is always the device font**, never a web font. We ask for 400 and 600; where 600 is missing the device renders 700, which is fine.
  - Atkinson Hyperlegible is **removed** (files and preload).
- **Weights:** 400 and 600 only. **No 700/900 in CSS** (1.x `900` roles are gone). Hierarchy comes from size and space.
- **Numerals:** `font-variant-numeric: tabular-nums` on every time, distance, stop count, bus number, code and postal code.
- **Base:** `html { font-size: calc(22px * var(--ts)) }`, `--ts ∈ {0.85, 1, 1.25, 1.5, 2}` (keys `small | normal | large | xlarge | xxlarge`; default `normal`). **Chrome cap:** `--tc: min(var(--ts), 1.4)` for bar buttons, the help pill and quiet buttons, so chrome never eats the screen at 200 %.
- **Big-text mode** = `--ts ≥ 1.5` (`:root[data-text-size="xlarge"|"xxlarge"]`, class `big` in the prototype). It is a **layout**, not a zoom: see §1.3 "Big-text rules". 85 % uses the 100 % layout.

| Role | rem (px @100 %) | Weight | LH | Big-text (≥ 150 %) | Use |
|---|---|---|---|---|---|
| `alert` | 2.4 (53) | 600 | 1.1 | 1.75 rem | 下一站下车 / 到站了，请下车 |
| `arrival` | 2.4 (53) | 600 | 1.1 | 1.6 rem | 到了 (seal scales with the viewport, not the text) |
| `count` | 2.3 (51) | 600 | 1.0 | 1.6 rem (1.4 rem inside the step card) | "25 分钟", "还有 4 站" numeral |
| `answer` | 1.9 (42) | 600 | 1.15 | 1.2 rem (a 5-character name stays on one line at 360 px) | Search answer zh name |
| `instruction` | 1.6 (35) | 600 | 1.2 | 1.2 rem, short form | Step instruction |
| `title` | 1.45 (32) | 600 | 1.2 | 1.1 rem | Screen titles, sheet titles |
| `greeting` | 1.3 (29) | 600 | 1.25 | 1.0 rem | 早上好，林阿姨 |
| `plate-zh` | 1.25 (28) | 600 | 1.15 | 1.0 rem | Place plate zh name (in lists) |
| `hero` | 1.15 (25) | 600 | 1.2 | 1.0 rem | Hero button, help buttons, row names |
| `body` | 1.0 (22) | 400 | 1.45 | same | Body |
| `plate-en` | 0.95 (21) | 600 | 1.2 | 0.8 rem | Sign English under a zh name |
| `label` | 0.9 (20) | 600 | 1.3 | 0.8 rem | Step number, section labels, chips |
| `caption` | 0.9 (20) | 400 | 1.4 | 0.8 rem, dropped where secondary | Sub-lines |
| `code` | 0.8 (18) | 600 | 1.3 | 0.7 rem | Code box text (postal, area, stop code) |

Floors: nothing but the map credit is under 17 px at 100 % (at 85 %: `code` 15 px is the floor). The driver card ignores `--ts` (H10).

**Typesetting rules (global, fixes audit "cross-cutting"):**
1. CJK headings, names and buttons: `word-break: keep-all; overflow-wrap: anywhere; text-wrap: balance`. Names never break inside ("林阿 / 姨" is a bug).
2. A number and its unit never split: `80 米`, `4 分钟`, `6 站`, `11:56` use `U+00A0` or a `.nb` span (`white-space: nowrap`).
3. A thin space `U+2009` at every Latin/CJK join that the copy doesn't already space ("Toa Payoh Central 附近"); i18n strings carry it, interpolation helpers add it.
4. English sign text keeps its printed case ("Tan Tock Seng Hosp", "Blk 79"); we never uppercase or translate it.
5. Times are `11:56` (24 h with no 上午/下午) in step cards and the viewer; full `上午 11:56` only in sentences that need the period.

### 1.3 Space, radii, elevation, targets, layout

- **Space:** `s-1` 4 · `s-2` 8 · `s-3` 12 · `s-4` 16 · **`s-5` 20 (gutter)** · `s-6` 24 · `s-8` 32. Blocks are `s-4` apart; big-text screens `s-3`.
- **Radii:** `r-xs` 6 (code box, line tag) · `r-s` 12 (bus number, chips) · `r-sign` 16 (sign plates) · `r-m` 20 (notes, fields) · `r-l` 28 (rows, cards, hero buttons) · `r-xl` 40 (step card, answer card, route card, sheets) · `r-pill` 999 (buttons).
- **Elevation:** `e-1` only (cards and rows: `0 1px 3px rgba(60,45,30,.08), 0 6px 20px rgba(60,45,30,.06)`; dark `0 2px 10px rgba(0,0,0,.5)`). Sheets use the scrim, not a bigger shadow. No blur, no glass.
- **Targets:** `tap` **56 px** every control · `tap-hero` **80 px** the one hero action per screen · `tap-call` **96 px** the call-family help button. ≥ 8 px between targets. Targets are px and never scale with `--ts` (they grow with their text, never shrink).
- **Columns:** phone full bleed, `s-5` gutters; ≥ 600 px a centred 480 px column; the viewer and `/android` have desktop layouts (V, WA). The 1.x desktop two-pane trip view is **removed** (guidance is a card, the map is a view).
- **Breakpoint check widths:** 320, 360, 390 (+ 1280/1440 for V, W, WA).

**Big-text rules (`--ts ≥ 1.5`).** Every frame obeys these; frames list their own extras.
1. **One action above the fold.** The screen's hero (or its one decision) is fully visible on 360×740 without scrolling.
2. Roles switch to their big-text sizes (table above). Chrome uses `--tc`.
3. **Drop secondary lines** (class `x-big`): sub-lines under row names, "·" meta tails, decorative icons in rows and help buttons, extra bus services on a sign card, the step "of n" count's ETA.
4. **Short forms** (class `only-big`/`not-big` pairs, i18n keys with `_s`): instructions lose their object ("走到这个巴士站" → "走到巴士站", "在这里等 [139] 号巴士" → "等 [139]"); timeline rows drop the vehicle word ("坐 [139] 号巴士，6 站" → "坐 [139]，6 站"); "你会看到这个牌子：" → "你会看到："; help buttons use short titles.
7. **Icons leave hero buttons** (再说一遍, 就走这条, 对，去这里…) so the label stays on one line at 360 px; the label carries the meaning.
5. Everything still wraps; nothing truncates or ellipsises (except the URL chip in the viewer preview). No horizontal scroll at 320 px.
6. Screen readers always get the long form (`aria-label` or visually hidden text), whatever is visible.

### 1.4 Icons

Custom set, 24 px grid, **2 px stroke** (was 2.2), round caps and joins, `currentColor`, inline `<symbol>` sprite. Base and 1.x additions are unchanged in meaning (archive §1.4, §6b–6h lists). Icons always carry a text label, except close, mute and map-close, which have `aria-label`s. Inline icons are `1.2em`; row discs 52 px with a 28 px icon; step glyphs 32 px.

New in 2.0 (Director approval, §9): `mic-ring` (the voice hero's mic, 60 px, same `mic` geometry at heavier 2.5 px stroke), `compass` (heading arrow disc, G-walk), `plate-pole` / `plate-exit` / `plate-platform` / `plate-change` (sign-card drawings, §3.2; drawn in CSS + SVG, not icons in the sprite), `more` (⋯ for "更多帮忙", "更多设置").

## 2. Motion, haptics, voice

### 2.1 Motion

Tokens unchanged from archive §2: `ease-out cubic-bezier(.2,.8,.2,1)` · `ease-spring cubic-bezier(.34,1.36,.64,1)` · `ease-in cubic-bezier(.4,0,1,1)` · `d-fast 160` · `d-base 280` · `d-slow 420` · `d-sheet 460` ms.

2.0 is calmer: less travel, fewer moving parts.
- **Screen push/pop:** incoming fades in and rises 8 px (`d-base`, ease-out); outgoing fades. No sideways slide (older eyes keep their place).
- **Answer swap** (不是，看下一个): the answer card fades out down 12 px and the next fades in from 12 px below (`d-base`). The count line updates after.
- **Step change:** the step card cross-fades its content (`d-base`); the tint colour transitions over `d-slow` (sage → sky when she boards).
- **Voice hero listening:** the ring breathes scale 1 → 1.08 → 1 over 1.6 s, and the outer halo fades 0.07 → 0.14. No ripples, no waveform.
- **Sheets:** rise with `ease-spring` over `d-sheet`, scrim fades `d-base`. Close: `ease-in` `d-base`.
- **Signature moments, unchanged:** H6/H6b get-off (saffron panel springs; ink takeover grows; 10 px saffron edge glow breathes 1.2 s; bell swing) and H12 arrival (seal stamps, path draws, dot lands, ripple, petals): archive §2 and §6c.1.
- **Bus arriving:** the arrival chip flips to saffron (`d-base`).
- **Reduce motion** (OS setting or Settings → 画面动作 → 少一点): every transition is a 120 ms cross-fade; the hero ring, live dot, ripples, petals and bell are static; the edge glow is a static ring; the arrival seal shows complete. Voice and haptics unchanged.

### 2.2 Haptics (unchanged)

The canonical six, archive §6c.13: `tick 12` · `confirm 20·40·20` · `attention 60·80·60` · `getoff 300·150·300·150·600` · `arrive 40·60·40·60·160` · `gentle 30·60·30`. 2.0 adds only uses, no names:

| New moment | Haptic |
|---|---|
| Voice search heard something (answer card appears) | `tick` |
| 对，去这里 / 就走这条 / 走这条 | `tick` |
| 不是，看下一个 | none (it is not a confirmation) |
| Long-press a place row (menu opens) | `tick` |
| Place removed · recents cleared | `confirm` |

### 2.3 Voice (TTS)

Unchanged rules (archive §4, §6c.14, §6e.8): platform TTS, zh-CN 0.9 / en 0.92, the spoken line is the on-screen headline, **再说一遍** repeats it. 2.0 adds:
- **Voice search answer:** when the answer card appears after speaking (not after typing), TTS says **是{zh name}吗？** / **Is it {en name}?** once (zh uses the zh name; with no zh name it reads the English name in both). Not spoken if voice is off. No other search line is spoken.
- **Route picked:** none (she is reading).
- **Every step headline** is spoken in its **long form** even when big-text shows the short form.

## 3. Components

Component names are the build's class / component names (BUILD-NOTES §2 maps the 1.x ones). Every component works at 85–200 %, light/dark, 320 px.

### 3.1 Place plate (`.plate`, `<Plate>`): every place name, everywhere

C's bilingual plate on B's calm palette. It is **how we write a place**, not a card: it can sit inside a row, a card, a sheet title or a sentence block.

```
陈笃生医院                ← plate-zh (600), c-ink
Tan Tock Seng Hospital    ← plate-en (600), c-ink-2, lang="en"
[NOVENA] [308433]         ← code boxes
```
- **zh line** = the zh name from the alias / zh-place DB (1.3); **en line** = the English sign/official name exactly as OneMap or LTA prints it. If no zh name exists, the en name moves up to the zh line's size and the en line is omitted (never machine-translated, D22). In the en UI the en name is line 1 and the zh name, when known, is line 2 (`lang="zh"`, `ink-2`).
- **Code boxes** (`.code`): `code` role, `font-variant-numeric: tabular-nums`, `letter-spacing: .04em`, 2 px `currentColor` border at 60 % opacity (`ink-2`), `r-xs`, padding 0 .4em, `white-space: nowrap`. Content, in this order, only what we have: **area** (OneMap planning area or estate, uppercase as printed: `NOVENA`, `TOA PAYOH`), **postal code** (`308433`), or for stops **stop code** (`52009`) and for stations the **station code** as a line tag (`[NS20]`, §1.1).
- **Variants:** `plate--answer` (search answer: zh `answer` role, en `hero`, codes `body`), `plate--row` (lists: `plate-zh`, `plate-en`, `code`), `plate--title` (screen titles "去 陈笃生医院": zh only + en as `caption` under the title), `plate--sun` (destination on get-off/arrival: saffron fill, on-saffron text, `r-sign`, 4 px saffron inset + 2 px on-saffron inner rule).
- Big-text: codes wrap under the names; the en line stays (it is what she matches on the sign); the area code box is dropped (`x-big`), the postal stays.
- SR: one text: "陈笃生医院，Tan Tock Seng Hospital，Novena，邮区 308433" / "Tan Tock Seng Hospital, Novena, postal code 308433". Codes are read digit by digit (`aria-label` with spaced digits).
- Fixes QA-80 (zh did-you-mean shows English only).

### 3.2 Sign card (`.signcard`, `<SignCard kind>`): what she will see

A drawn, simplified sign, **built from data, never a photo, never an operator livery**. Sits under the line "你会看到这个牌子：/ Look for this sign:" (`label`). Colours are fixed (they do not theme): sign ink `#23201B`, paper `#F6F2EA`, saffron `#FFD23F`; in dark mode the plate gets a 3 px `#CFC6BA` inset rule so it separates from the dark tint.

| Kind | Drawing | Content (data) | Lit in saffron |
|---|---|---|---|
| `pole` (bus stop) | 10 px pole (currentColor at 55 %) left of an ink plate, `r-sign` | bus icon + stop name as printed (`Toa Payoh Int`), stop code (`52009`), service plates (paper chips, ink numbers) | **her service** (saffron chip + 3 px saffron halo). Big-text: only her service is shown |
| `exit` (MRT exit, out) | saffron square box (min 64 px, `r-xs`) with the exit letter in ink 600 `count` size, beside a paper line `Exit B · Tan Tock Seng Hospital` | exit code exactly as printed (`B`, `A1`) + the exit table's sign text | the box itself |
| `platform` (board train) | ink plate with a line tag (stripe + code) + `往 HarbourFront 方向` / `towards HarbourFront`, the station name + code as on the sign (`Novena · 诺维娜 NS20`) | line, towards (terminus as printed, or for CCL the next interchange, archive §6d.6b) | the towards name (saffron underline 4 px) |
| `change` (interchange) | two line tags with an arrow between: `[NS] → [CC]`, then `Circle Line · towards HarbourFront` | from-line, to-line, towards | the to-line tag gets a saffron halo |
| `dest` | `plate--sun` with the destination name | destination plate | whole plate |

- **Only shown when the data exists** (stop code + name from LTA BusStops; exits from the curated exit table; towards from the engine). Otherwise the card is omitted and the instruction stands alone. No landmark cards in 2.0 (needs new data, README risk).
- SR: the sign card is one `role="img"` with `aria-label` = "牌子上写着：Toa Payoh Int，车站编号 5 2 0 0 9，你坐 139 号" / "The sign says: Toa Payoh Int, stop 5 2 0 0 9, your bus is 139".
- `data-testid`: `signcard` with `data-kind`.

### 3.3 Step card (`.stepcard`, `<StepCard kind>`): one step, full height

The guidance screen **is** the step card. Full height between the top bar and the quiet map row, `r-xl`, padding `s-5` (big-text `s-4`), tinted by kind. Order, top to bottom (fixes audit #1, #2):

1. **Step number** (`label`): `第 1 步，共 4 步` / `Step 1 of 4` (+ `· 11:56 到` / `· arrive 11:56` at 100 %, dropped at big-text). Tap → all-steps sheet (G-all).
2. **Instruction** (`instruction`, long form; short form at big-text).
3. **Distance / count line** (`hero` role 600): `还有 120 米 · 2 分钟` / `120 m to go · 2 min`; on a ride `还有 4 站` in the `count` role.
4. **Sign card** (§3.2) with its "你会看到这个牌子：" line, or the **arrival chip** (wait), or the **stops list** (ride).
5. Spacer.
6. **Step action** (only wait/ride/manual): `我上车了` / `我下车了` / `下一步` — secondary 56 (primary 80 in manual mode or weak location, archive §6c.7).
7. **再说一遍 / Say it again** — hero 80, `c-surface` with `e-1`, speaker icon. Always present.
8. **上一步 / 下一步** — two secondary 56 buttons side by side (one column at big-text). **放口袋 / Pocket** joins as a third quiet 56 button on walk/ride steps (moon icon).

| Kind | Tint | Glyph | Notes |
|---|---|---|---|
| `walk` | `c-walk` | walk | heading disc (G-walk) when the compass is reliable |
| `wait-bus` / `wait-train` | `c-primary-soft` | bus / train | arrival chip (bus) or platform sign (train) |
| `ride-bus` / `ride-train` | `c-ride` | bus / train | stops-left numeral + next stop + stops list |
| `transfer` | `c-walk` | walk + next line tag | `change` sign card |
| `exit` (walk out of a station) | `c-walk` | walk | `exit` sign card |
| `last-walk` | `c-walk` | walk | `dest` sign card (saffron plate) |
| `get-off-next` | `c-saffron` (whole card) | bell | H6 |
| `get-off-now` | ink takeover | exit | H6b |

- Trip notes (§3.10) sit at the top of the card, above the step number. Max one.
- No map behind it. The quiet **看地图 / Show map** row under the card opens the map view (M).
- SR: the card is a `region` labelled by the instruction; step changes go to the polite live region (long form).

### 3.4 Voice hero (`.voice`, `<VoiceHero>`)

The big tea-clay button on Home. `c-primary` fill, `on-primary` text, `r-xl`, `flex: 1`, min 240 px (big-text 200 px), max 420 px. Centre: a 120 px ring (96 px big-text) with the `mic-ring` icon 60 px, then **按这里，说你要去哪里** / **Tap here and say where you want to go** (`greeting` role, 2 lines balanced).
- States: `idle` · `pressed` (scale .98) · `listening` (the ring breathes; label **我在听…** / **I'm listening…**; navigates to H2 listening at once — the hero itself never shows results) · `unsupported` (no speech recognition: the hero is **not shown**; Home shows the typed-search button as the hero, H1 variant `nostt`) · `offline` (label stays, second line `需要网络` / `Needs internet` with `wifi-off`; tap → toast-free polite announcement and the typed button gets focus).
- SR: button "说出要去的地方" / "Say where you want to go".

### 3.5 Answer card (`.answer`, `<AnswerCard>`)

One search result, very large, for voice search (H2-voice). `c-surface`, `r-xl`, `e-1`, padding `s-6` (`s-5` big-text), content centred vertically: place icon disc (56 px, jade-soft / primary-soft by type) → `plate--answer` → one quiet line **在 {area}，邮区 {postal}** / **In {area}, postal code {postal}** only when the plate has no code boxes (otherwise the codes say it).
- Below the card: hero **对，去这里** / **Yes, go here** (primary 80, check icon) → secondary **不是，看下一个** / **No, show the next one** (56) → count line (`caption`, centred): **还有 {n} 个差不多的地方** / **{n} more places like this**.
- SR: the card is `role="group"` labelled "是这里吗？" + the plate text. Focus lands on the title "是这里吗？" when it appears.

### 3.6 Route timeline (`.tl`) and route card (`.way`)

- **Route card** (`.way`): `c-surface`, `r-xl`, `e-1`, padding `s-6`/`s-5`. Duration `count` role (`25 分钟`), then `caption`: `大约 11:56 到 · {why}` where `{why}` is the pick reason (§H3), then the timeline.
- **Timeline** (`.tl`, `<ol>`): one row per leg. 46 px dot (40 big-text) tinted by kind (walk sage, ride sky) with the glyph; a 4 px `c-line` rail between dots; text `hero` role (big-text `body`). **Words, never bare numbers** (audit #8): `走 4 分钟` · `坐 [139] 号巴士，6 站` · `坐 [NS] 南北线，往 Marina South Pier 方向，3 站` · `在 Newton 换 [DT] 滨海市区线` · `走 1 分钟到医院`. The bus number always sits in a `.busno`; lines always in a line tag.
- SR: the list is read as the sentence of archive §5.2 SR rules ("走路 4 分钟，然后坐 139 号巴士 6 站，然后走路 1 分钟").

### 3.7 Help buttons (`.hb`)

Rows in the help sheet. `r-l`, min 80 px, `hero` role text, left-aligned, 52 px icon disc (hidden at big-text).
- `.hb.call` — `c-jade` fill, `on-jade`, **96 px**, phone icon: the first one, always.
- `.hb.plain` — `c-surface`, `e-1`, 80 px.
- `.hb.more` — quiet 56 px text button with chevron: **更多帮忙 ›** / **More help ›**.
- `.e995` — outlined `c-danger` 2 px, `danger` text, transparent, 56 px, **last**, never filled.

### 3.8 Driver card (`.driver`, `<DriverCard>`)

Full-bleed, **always white** (`#FFFFFF` / `#1D1915`, 17.5 : 1, both themes), ignores `--ts`, keeps the screen awake, allows landscape. Content is **fitted** to the screen: font sizes step down by 1 px from the max until nothing wraps mid-word and the whole card fits above the fold (measure loop; max/min px per line below). Postal code on saffron, always above the fold.

| Line | Content | Max → min px |
|---|---|---|
| Lead | **请载我到 · Please take me to** (both languages always) | 20 fixed |
| Name | English name as printed | 64 → 30 |
| Address | street, `Singapore` | 34 → 20 |
| Postal | `308433` on saffron, `r-sign` | 64 → 40 |
| zh | zh name (if any) | 32 → 22 |

Close ✕ 64 px ink disc top-right (SR 关上 / Close). Under the card: the switch row (H10).

### 3.9 Banner (`.banner`): one sentence, never more

For disruption (saffron rule), update (jade rule), resume/killed (jade rule), sample mode (saffron-soft fill). `c-surface`, 8 px left rule, `r-m`, padding `s-3 s-4`, a 28 px icon, **one sentence** (`body`, 600 for the key words), optional one action as a 56 px quiet button *inside the banner* on its own line, optional ✕ 56 px. Second sentences go to the sheet or the trip note it opens. Banners live in flow (never over a map, never sticky).

### 3.10 Trip note (`.tripnote`), state panel (`.state`), toast

- **Trip note:** unchanged component (archive §6c.10): `c-surface-2`, `r-m`, 28 px ink icon, `label` text + optional `caption` line + optional ✕, buttons on a row below. Priority list unchanged. In 2.0 it sits at the top of the step card.
- **State panel:** unchanged (archive §6b): 72 px `c-surface-2` icon tile → `title` → `body` `ink-2` → buttons (hero 80, secondary 56). Calm, no red.
- **Toast:** `c-ink` card, `c-ink-inv` text, `r-l`, check icon, 3.6 s, `role=status`, 24 px above the bottom safe area. One at a time.

### 3.11 Sheets (`.sheet`) and the dock (`.dock`)

- **Sheet:** bottom sheet on `c-scrim`, `c-canvas`, `r-xl` top corners, padding `s-5`, max height 92 %, scrolls inside; title (`title`) + ✕ (56, 关上 / Close) in a bar. Every sheet is a history entry; Back closes the topmost first.
- **Dock:** a sticky bottom area for a screen's hero when content can scroll past it (H3 alternatives, settings subpages with Save, P5b, W). `c-canvas` with a 1 px `c-line` top edge, padding `s-3 s-5` + safe area. Content scrolls under it; the last content block has dock-height bottom padding (audit H4 fare line). Home has **no dock** in 2.0 (回家 is a row near the top).

### 3.12 Buttons, rows, fields

- `.btn` pill, min 56, `hero` role at `--tc`. Variants: `primary` (tea clay), `hero` (80 px, `r-l`), `sec` (`c-surface` + 2 px `c-line` inset), `quiet` (transparent, ink), `ink` (help pill), `jade` (call, share), `danger-fill` (995 confirm only). Disabled: never greyed below AAA; use `aria-disabled` + a second line saying why (`需要网络`).
- `.helpbtn` — the ink **帮忙** pill, min 56, `--tc`; in guidance it is **top-left** (audit #10).
- `.endbtn` — quiet **结束** text button, top-right, `ink-2`, 56.
- `.row` — 80 px tappable row, `c-surface`, `r-l`, `e-1`, 52 px disc · name (`hero`) · optional sub (`caption`, `x-big`) · chevron. Place rows put a `plate--row` in the name slot.
- `.prow` — search list row: 56 px disc (hidden at big-text) · `plate--row` · chevron; min 96 px; three fit on 360×740 at 200 %.
- `.seg` / switch rows / `.field2`: unchanged behaviour (archive §5.0, §6e.4, 6f.7) with 2.0 tokens; inputs 64 px, `r-m`.
- **Section label** (`.sect`): `label` role, `ink-2`, `s-2` above its list.

### 3.13 Other carried components (restyled only)

Arrival chip `.arrchip` (6 states, archive §6d.1), load tags `.loadtag` (§6d.2), exit tag `.exittag` (§6d.5, now also the sign card `exit`), line tag, sharing pill `.sharepill` (§6e.1 states), update bar `.updbar` (§6f.3), install card (§6f.4), leaf chip (§6f.5), heard line `.heard` (§6g.3), seal `<Seal>`, wordmark (live text "怎么去?" in device CJK 600 next to the seal; no 900).

## 4. Frames

### 4.0 Shared rules and the frame index

- Every screen, sheet and dialog is a history entry; Back closes the topmost sheet first. Guidance Back → End-trip sheet (D8), never silent.
- Light and dark from tokens; 85/100 % share the 100 % layout; 150/200 % follow §1.3 big-text rules; no horizontal scroll at 320 px; targets ≥ 56 px, one 80 px hero.
- No red except 995. Banned words (direction §3) apply. Calm, honest copy.
- **Never during a trip** (archive §6f, §6h): update bar, What's new, install card, in-app-browser bar, get-app card, permission explainers (except at Start), battery guide screen.
- **Baselines:** `v2-{frame}-{state}-{light|dark}-{100|200}-{zh|en}.png` at 390×844 DPR 2, plus `-360-200` (360×740) for every frame marked ★, and `-85` for F1 size, H1, H5 walk and H6. V, W and WA also at 1440×900.
- `data-testid`s from 1.x stay unless a frame renames them.

| Area | Frames |
|---|---|
| First run | F1-lang, F1-size, F1-name, F1-home (+ confirm, B1 which block), F2 location (web), A2–A6 (native, restyle only) |
| Home | H1 default ★, nohome, noplaces, recentsoff, nostt, offline, disruption, update, install, iab, nudge, helponly, killed, stale, resume, whatsnew, place menu |
| Search | H2-listen, H2-voice (answer, next, last), H2-voice states, H2-list (empty/recent, results, alias, assist, did-you-mean, guess, none, error, busy, offline), modes |
| Routes | H3 best ★, states, disruption, reroute, H3a alternatives ★, H3b options, G2 builder, H4j journey, G6 end-first |
| Guidance | H5 walk ★, heading, wait-bus ★, bus-arriving, wait-train, ride-bus ★, ride-train, MRT estimate, H6 get-off-next ★, H6b get-off-now ★, transfer ★, exit, last-walk, H12 arrival ★ (+ home, waypoint G3), H11 off-route, G1 pocket, sharing pill, notes, manual, M map view, G-all steps, end-trip sheet |
| Help | H9 help ★, H9m more help, 995 confirm, help-only note, H10w where am I, H10 driver ★ (dest/home/here, offline, taxi) |
| Family | P1 share (choose, nocontacts, preparing, failed, sent, active sheet, stopped, expired), V viewer (15 states, phone + desktop) ★, P3/P4 contacts, P5a/P5b setup (senior), W `/setup` |
| Settings | S home ★, S-me, S-places (+ long-press menu, rename, remove), S-family, S-size ★, S-lang, S-colour, S-sound, S-route, S-more (motion, battery, errors, permissions, notifications, install, report, get app, recents, delete all) |
| Pages | L2 About, L1 Privacy, WA `/android`, L3 update + What's new 2.0, C1/C2 native, X1 not found, toasts, notifications (N) |

---

### F1 First run (once; 4 pages; skippable)

One question per page, no scrolling at any size (audit F1). Shown before Home on first launch (flag rules: archive §6b F1).

Every page: top row = **第 {n} 步，共 4 步** / **Step {n} of 4** (`label`, ink-2; not dots; big-text short **第 {n} 步** / **Step {n}**, SR keeps the long form) left, **跳过** / **Skip** right (quiet 56; SR "跳过，以后可以在设置里改" / "Skip. You can change this later in Settings"). Hero at the bottom: **下一步** / **Next** (primary 80). Skip → Home with defaults (中文, 100 %, no name, no Home).

**F1-lang · 你好！/ Hello!** — title always bilingual (two lines, `title`). Two 96 px choice cards, each in its own language with `lang`: **中文** · **English**. Tapping re-renders at once. Back → leaves the app (root).

**F1-size · 这样看得清楚吗？/ Can you read this easily?**
- A live preview card (`c-surface`, `r-xl`): `早上好，林阿姨` (`greeting`) + `今天想去哪里？` (`body`) — the whole page renders at the chosen size; that is the preview.
- Two big buttons side by side (one column at big-text), text only: **大一点** / **Bigger** · **小一点** / **Smaller**. Each steps through 85 → 100 → 125 → 150 → 200 %. Under them, the current size in words: `现在：标准 100%` / `Now: Standard 100%` (`label`), using the SR names of archive §6f.11 (较小 85% / 标准 100% / 大 125% / 特大 150% / 最大 200%).
- 大一点 is `aria-disabled` at 200 % (caption `已经是最大了` / `This is the largest`); 小一点 at 85 %. Only while 85 % is shown: caption **字会变小。看不清楚，可以在设置里改回来。** / **Text gets smaller. If it's hard to read, change it back in Settings.**
- Starts at 100 %. Big-text: preview card padding `s-4`; the two buttons stay side by side; hero still above the fold on 360×740 at 200 %.
- SR: buttons "大一点，现在是标准 100%" / "Bigger, now Standard 100%"; each change announced politely: "大，125%" / "Large, 125%".
- Back → F1-lang.

**F1-name · 怎么称呼你？/ What should we call you?** — copy: archive §6b F1 page 2 (body, field label, placeholder, 20 chars). Buttons: hero **下一步** (empty = skip) · quiet **不用了** / **No thanks**. Back → F1-size.

**F1-home · 你的家在哪里？/ Where do you live?** — body **设好了，以后一按就带你回家。** / **Set it once, and one tap takes you home.** Three 80 px rows: **说出或打出地址** / **Say or type an address** (mic) → H2 in set-home mode · **用我现在的位置** / **Use where I am now** (locate) → F2 if needed → reverse geocode · quiet **以后再说** / **Later**. No hero (the rows are the choices).
- **Confirm** (same page, replaces the rows): `c-surface` card, `r-xl`: label **家** / **Home**, the address as a `plate--row` (zh estate name if known + `Blk 79 Toa Payoh Lor 4` + `[310079]`), hero **对，就是这里** / **Yes, that's it** · secondary **不对，换一个** / **Not right? Pick another** (from location → B1) or **不对，重新找** / **No, search again** (from search → H2). Then Home with toast `设好了！` / `All set!`.
- **B1 Which block?** archive §6i.1, restyled: block rows are `plate--row` with `[postal]` code boxes.
- Back → F1-name; from set-home search → F1-home.
- Baselines: `F1-lang`, `F1-size-{85,100,200}`, `F1-name`, `F1-home`, `F1-home-confirm`, `B1-list`, `B1-none`, `B1-error`.

### F2 Location permission (web) · A2–A6 (native)

Sheets restyled to §3.11 with the 72 px `c-primary-soft` tile. Copy unchanged: F2 explainer, denied (Android/iPhone steps), unavailable — archive §6b F2; native A2 explainer, A3 approximate, A4 denied, A3 notifications, A5 trip note, A6 DND — archive §6h.2–6h.3. Pictures stay inline SVG (classes `ig-*` read the 2.0 tokens). Hero 80 px for the first button. Back → closes the sheet.

---

### H1 Home ★

**Purpose:** say where you want to go. Nothing else (audit #7).

**Layout (default, Home set):**
1. **Bar:** seal 44 px (decorative) · spacer · **帮忙** / **Help** (ink pill 56 → H9; principle 7 keeps it on every screen) · **我** / **Me** (secondary 56, person icon; → Settings; SR "设置" / "Settings"). At 360 px and 200 % both buttons share the row (`--tc` cap); the seal hides first if they don't fit.
2. **Greeting** (`greeting`, one line): `早上好，林阿姨` / `Good morning, Auntie Lin` (下午好 12:00–17:59 / 晚上好 from 18:00; no name → `早上好` with no comma). The date and "今天想去哪里？" are gone (the hero asks).
3. **Voice hero** (§3.4): **按这里，说你要去哪里** / **Tap here and say where you want to go** → H2-listen.
4. **打字找地方** / **Type a place** — secondary 56, keyboard-free label, `search` icon → H2-list.
5. **回家** / **Take me home** — `.row`, home disc, `hero` name, chevron → H3 to Home (already near home: toast archive §6 H1 `你现在就在家附近，不用找路啦。` / `You're already near home. No trip needed.`).
6. **常去的地方** / **My places** (`.sect`), then one `.row` per saved place (max 5), each a `plate--row` (label `诊所` as zh line + the place name as the en/sub line, e.g. `诊所` / `陈笃生医院`) → H3 to that place. Rows are the 1.x tiles, as rows (audit: a third of the height).
7. End of list: quiet **改常去的地方** / **Edit my places** (56) → S-places.

**Long-press a place row** (QA-78): 500 ms → `tick` → **place menu** sheet: title = the place plate · **改名字** / **Rename** (secondary 56, `edit`) → rename sheet (S-places) · **换地址** / **Change address** (secondary 56) → H2 in place mode · **删掉这个地方** / **Remove this place** (secondary 56, `trash`) → remove confirm (S-places) · **不用了** / **Cancel** (quiet). The long-press is a shortcut only: every action also exists in S-places (principle 3). The 回家 row long-press opens the same menu with **换地址** and **删掉家** / **Remove Home**. SR: each row has `aria-description` "长按可以改" / "Press and hold to edit"; the menu is also reachable via the S-places path.

**Variants and states:**
| State | What changes | Copy zh / en |
|---|---|---|
| `nohome` | Row 5 becomes **设好你的家** / **Set your Home** (home disc, saffron-soft) → H2 set-home | |
| `noplaces` | No section 6; one dashed 80 px row **加一个常去的地方** / **Add a place you go often** (`plus`) → H2 add-place; quiet **让家人帮我设置** / **Let family set it up for me** → P5a | |
| `nostt` (no speech recognition) | No voice hero; **打字找地方** becomes the hero (primary 80, `search`), and the free space goes to the rows | |
| `offline` | A banner (§3.9, `wifi-off`, `c-surface-2` fill, no rule) above the greeting: **没有网络，已经存的地方还能看。** / **No internet. Your saved places are still here.** Voice hero, 打字找地方, 回家 and place rows keep their labels and add the second line **需要网络** / **Needs internet** (archive §6f.6 behaviour: tap → polite "需要网络。连上网络以后再按。"). | |
| `disruption` | Only when a recent trip uses the line (archive §6d.3 rule): saffron-rule banner above the greeting, one sentence: **[NE] 东北线有些站暂时没有地铁。** / **[NE] North East Line: no trains at some stations.** Tap → H3 to that recent destination in reroute mode. | |
| `update` | `.updbar` above the greeting: **有新版本 · 点这里更新** / **New version · tap to update** (+ `updating`, `slow` copy archive §6f.3; native D1 `有新版本 {v} · 去下载`) | |
| `install` | Install card under the place rows (archive §6f.4 copy and rules; Android / iOS guide / Open in Safari) | |
| `iab` | In-app-browser band at the very top (archive §6f.4 L4d copy) | |
| `nudge` | One-time note under 回家 (archive §6i.3 copy) | |
| `helponly` | Saffron-soft banner under the bar: **{fam} 的页面显示你需要帮忙。** / **{fam}'s page shows you need help.** + quiet **我没事了** / **I'm okay now** (archive §6e.3) | |
| `killed` (native) | Jade-rule banner: **上次行程中，手机把怎么去关掉了。** / **Last trip, your phone closed 怎么去.** + **去设置** / **Set it up** → B1 (archive §6h.4) | |
| `stale` | Sheet on open: archive §6c.6 stale-trip copy (继续 / 结束) | |
| `resume` | Straight to H5 with toast `继续上次的行程` / `Continuing your trip` (archive §6c.6) | |
| `whatsnew` | What's new 2.0 sheet once (L3) | |

- Only one banner shows at a time, in this priority: helponly > offline > disruption > killed > update. The others wait.
- **Big-text:** greeting 1.0 rem one line (name never breaks); hero min 200 px with a 96 px ring and a 2-line label; row icons hidden; rows 80 px with the name only. Above the fold on 360×740 @200 %: greeting, hero, 打字找地方, 回家.
- **SR:** greeting is `h1`; hero "说出要去的地方"; place rows "诊所，陈笃生医院" / "Clinic, Tan Tock Seng Hospital".
- **Back →** leaves the app (root).
- Baselines: `H1-default`, `-nohome`, `-noplaces`, `-nostt`, `-offline`, `-disruption`, `-update`, `-install`, `-iab`, `-nudge`, `-helponly`, `-killed`, `-placemenu`, `-85`.

---

### H2 Search

Two ways in, two layouts (owner default): **speaking → one place at a time; typing → a 3-row list.**

#### H2-listen (from the voice hero)

Full screen, calm. Bar: **‹ 返回** / **‹ Back** (secondary 56). Centre: the 120 px tea-clay ring with the mic (breathing), **我在听…** / **I'm listening…** (`title`), sub **请说地方的名字，比如“陈笃生医院”。** / **Say the name of the place, like "Tan Tock Seng Hospital".** (`body`, ink-2). Under it, the words so far in quotes (`hero`, ink) when partial results exist. Bottom: **停止** / **Stop** (secondary 56) · quiet **打字找** / **Type instead** → H2-list.
- Ends on silence → H2-voice with the recognised text; recognition language zh-CN / en-SG (unchanged).
- States (title · body · buttons), restyled to the state panel, copy archive §6g.4: `nohear` 没听到声音 · `nomatch` 没听清楚 (both: hero **再说一次** / **Try again** + quiet **打字找**) · `nomic` 没法用麦克风 (quiet **打字找** only) · `offline` 说话找地方需要网络 (quiet **打字找**).
- SR: polite "我在听，请说地方名字" / "I'm listening, say the place"; focus on Stop.
- **Back →** stops listening, H1.

#### H2-voice "是这里吗？" (one place at a time) ★

1. Bar: **‹ 返回** (→ H1) · **帮忙** (ink pill → H9).
2. **Heard line** (`.heard`, archive §6g.3 behaviour): **你说：“陈笃生”** / **You said: "tan tock seng"** + **改一改** / **Change** → H2-list with the text in the field and the keyboard open.
3. **是这里吗？** / **Is it this place?** (`title`, `h1`).
4. **Answer card** (§3.5): the top result as `plate--answer`.
5. Hero **对，去这里** / **Yes, go here** → H3 (destination set; Recent updated).
6. Secondary **不是，看下一个** / **No, show the next one** → next result (answer swap motion).
7. Count line: **还有 {n} 个差不多的地方** / **{n} more places like this**; on the last result: **这是最后一个了** / **That was the last one**.

- **Last result, then 不是:** the card is replaced by a state panel: **没有别的了** / **That's all I found** · body **可以再说一次，或者打字找。** / **You can say it again, or type it.** · hero **再说一次** / **Say it again** → H2-listen · secondary **看全部 {n} 个** / **See all {n}** → H2-list with these results · quiet **打字找** / **Type instead**.
- **Did-you-mean / alias / guess** (archive §6g.2): in voice mode they shape the order, and the quiet line sits under the title: alias **“{q}”就是“{full}”** / **"{q}" means "{full}"**; guess **按“{term}”找到的** / **Found by "{term}"**; did-you-mean title becomes **你是不是要找这个？** / **Did you mean this one?**.
- **Assist running** (Layer 2, honest two-step): the card area shows the state panel line **换个说法再找找…** / **Trying other names for it…** (static `search` icon, no spinner; only after 400 ms; then the first result appears).
- **None:** state panel **没找到“{q}”** / **Couldn't find "{q}"** · body **换个说法试试，比如“医院”“巴刹”、地址或邮区编号。** / **Try other words, like "hospital", "market", an address or a postal code.** · hero **再说一次** / **Say it again** · secondary **打字找** / **Type instead** · quiet **问家人** / **Ask family** → P3 call list (audit: no dead end). Error / busy / offline: state panels with archive §6b F4 copy, hero **再试一次**.
- TTS: **是{zh}吗？** (§2.3).
- **Big-text:** title 1.1 rem; answer zh 1.2 rem (names never break); the heard line loses its icon; area box dropped; **对，去这里 above the fold on 360×740 @200 %**.
- SR: focus to the title; polite "你说的是：{text}。是{name}吗？还有 {n} 个。" / "You said: {text}. Is it {name}? {n} more."
- **Back →** H1 (not to the previous answer: 不是 is the way forward, Back is "leave").
- Baselines: `H2-voice-answer`, `-next`, `-last`, `-end`, `-alias`, `-assist`, `-none`, `-offline`.

#### H2-list (typed search: 3 rows) ★

1. Bar: **‹ 返回** · **帮忙**.
2. Title **去哪里？** / **Where to?** (`title`).
3. **Field** (`.field2` 64 px, label **地方名字、地址或邮区编号** / **Place name, address or postal code**, autofocus, clear ✕ 56) with the mic button (56, SR 用说的 / Speak) at its end → H2-listen. Hidden mic when no STT.
4. **List**, each row a `.prow` with a `plate--row` (zh name · sign English · `[AREA] [postal]`):
   - Empty field: section **最近去过** / **Recent** + up to 5 recent destinations (archive §6d.9 store). None → nothing (no empty state).
   - Typing (debounced as today): section **找到这些地方** / **Places found** + results.
   - Alias quiet line, assist line, did-you-mean section **你是不是要找：** / **Did you mean:**, guess line: copy and order archive §6g.2.
5. **3 rows per screen, then scroll.** At big-text the title, the field label and the section header become visually hidden (kept for SR, class `sr-big`), the en line drops to 0.75 rem and the area box goes, so three `.prow`s fit under the field on 390×844 and 2½ on 360×740 (the third row peeks, which says "scroll for more"). No "more" button; the list scrolls; max 8 rows (+ up to 8 did-you-mean).
- States: loading (three `c-surface-2` row skeletons, static at reduce motion; SR "我在找" / "Looking"), none / error / busy / offline as state panels (archive §6b F4, §6g.2 (d)); offline keeps the Recent list under the one-line panel **没有网络，先看看最近去过的地方。** / **No internet. Here are your recent places.** (audit: lead with what works).
- **Modes** (title changes, rest identical): set-home **找你的家** / **Find your home**; add place **加一个地方** / **Add a place**; add stop **加一个地方** (G2); from **从哪里出发？** / **Where are you starting from?**. In modes, a voice search still uses H2-voice, with the hero **对，就是这里** / **Yes, that's it**.
- SR: field label as visible; result rows "陈笃生医院，Tan Tock Seng Hospital，Novena，邮区 308433"; counts as archive §6g.2.
- **Back →** H1 (or the mode's caller: F1-home, S-places, G2, H3 from-mode).
- Baselines: `H2-list-recent`, `-results`, `-alias`, `-assist`, `-didyoumean`, `-guess`, `-none`, `-error`, `-offline`, `-sethome`.

---

### H3 Route: one best way ★

**Purpose:** one decision — go this way (audit #3).

1. Bar: **‹ 返回** (→ H2 or H1) · **帮忙**.
2. Title `plate--title`: **去 陈笃生医院** / **To Tan Tock Seng Hospital** (ink, never primary), with the en sign name as `caption` under it in the zh UI.
3. From line (`caption`, ink-2, one line, tappable 56 px quiet button): **从 家出发 · 换** / **From Home · change** → H2 from-mode. With location: **从 你现在的地方** / **From where you are**.
4. **Route card** (§3.6): `25 分钟` · `大约 11:56 到 · {why}` · timeline.
   - `{why}` from the pick and her preference (Settings → 怎么走): **走路最少的路** / **The least walking** · **换车最少的路** / **The fewest changes** · **最快的路** / **The fastest** · single option: **只有这一条好走的路** / **The one easy way**.
   - Fare caption when known (archive §6d.8): `车费约 $1.19（成人卡）` / `Fare about $1.19 (adult card)`; with 乐龄卡 on: `乐龄卡更便宜` / `less with a senior card`. Dropped at big-text.
   - Live first bus (archive §6d.1): `下一班 [139]：4 分钟 · 实时` / `Next [139]: 4 min · Live` (or `约` / `按时间表`).
5. Hero **就走这条** / **Go this way** (primary 80) → starts the trip (H5). If a trip is active → G6 end-first sheet (archive §6c.9 copy).
6. Quiet **看看别的路** / **See other ways** → H3a (hidden when there is only one).
7. A quiet row of three 56 px text buttons, wrapping: **出发前告诉家人** / **Tell family first** (→ P1) · **看地图** / **Show map** (→ M, overview) · **更多** / **More** (→ sheet: **路线选项** / **Route options** → H3b · **加一个地方** / **Add a stop** → G2 · **对调起点和终点** / **Swap start and end**).

- **States** (state panel replaces 4–6; title and from line stay): loading `我在帮你找路…` (+ 6 s line), none, close, outside ×2, error, busy, offline — copy archive §6b F3 (none adds **给司机看地址** → H10). Loading shows one card-shaped skeleton (not two) and the seal with the pulsing dot.
- **Disruption** (archive §6d.3 rules): banner above the card, one sentence: **[NE] 东北线有些站暂时没有地铁，这条路不经过那里。** / **[NE] North East Line: no trains at some stations. This way avoids them.** If every way uses the line: **[NE] 东北线有些站暂时没有地铁。** + **找别的路** inside the banner → reroute; the affected route's card shows `有些站没有地铁` in its timeline row. **看 LTA 的通知** sheet: archive §6d.3.
- **Last bus gone / not running:** timeline row gets the arrival-chip sentence; the pick moves to another way; if none, state panel with **找别的路** / **给司机看地址** (archive §6d.1).
- **Reroute mode** (T4, from 找别的路): title **换一条路去 {plate}** / **Another way to {plate}**, loading line `我在找不坐 {line} 的路…`, jade note under the title (archive §6d.4).
- **Big-text:** the en caption under the title and the card's `{why}`, fare and next-bus lines are dropped; the timeline uses the short row form ("坐 [139]，6 站"); the title stays one line; **就走这条 is above the fold on 360×740 @200 %** (audit #3).
- SR: card = one sentence (§3.6); hero "就走这条，25 分钟，大约 11:56 到".
- **Back →** H2 (or H1 from a row).
- Baselines: `H3-best`, `-one`, `-loading`, `-none`, `-close`, `-outside`, `-error`, `-offline`, `-disruption`, `-lastbus`, `-reroute`.

### H3a Other ways (看看别的路) ★

Bar ‹ 返回 (→ H3) · 帮忙. Title **别的路** / **Other ways**. Up to **3 alternative cards** (the H3 pick is not repeated), each a compact `.way`: a label in `label` role — **最快** / **Fastest** · **换车最少** / **Fewest changes** · **走路最少** / **Least walking** · **不用换车** / **No changes** — then `count` duration + `大约 12:04 到`, the timeline (words), the walk total `一共走 9 分钟` / `9 min walking in all`, then a secondary 56 **走这条** / **Go this way** inside the card (the card itself is not a second target, audit H3 low).
- Under the cards: quiet **路线选项** / **Route options** → H3b.
- Big-text: one card per screen height; label + duration + timeline + button stay; walk total dropped.
- SR: each card a `group` labelled with the sentence; button "走这条，最快，18 分钟".
- **Back →** H3. Baselines: `H3a-three`, `H3a-two`, `H3a-disrupted`.

### H3b Route options (sheet)

Title **怎么走比较好？** / **Which way suits you?** · stacked radio rows (56+): **走路最少** / **Least walking** (default) · **换车最少** / **Fewest changes** · **最快** / **Fastest**. Caption: **以后找路都会先这样选。可以在设置里改。** / **I'll pick this way first from now on. You can change it in Settings.** A pick re-picks the H3 route at once, closes the sheet, polite `现在先给你看：{label}` / `Now showing first: {label}`. Same setting as S-route. Back → H3.

### G2 Multi-stop builder · H4j Today's trip · G6 end-first

Restyled only; copy and behaviour archive §6c.3 (G2), §6c.4 (H4 journey), §6c.9 (G6). Stops are `plate--row`s; number discs `c-primary-soft`; H4j uses the §3.6 timeline per segment and keeps its map card (the only route screen with an inline map, because a journey needs the overview); dock **开始出发** / **Start** (80). Baselines `G2-two`, `G2-five`, `G2-dwell`, `H4j-3`, `G6-endfirst`.

**Removed:** the 1.x H4 Trip overview screen for single trips (H3 now starts the trip; its map is behind 看地图; "Tell family before I go" moved to H3). The 1.x 3-card route list (now H3 + H3a).

---

### H5 Guidance (the step card)

**Shared layout for every step** (fixes audit #1, #2, #5, #10):
1. **Top bar** (in flow, `c-canvas`): **帮忙** / **Help** ink pill **left** (help icon; → H9) · voice toggle (56 round, speaker / mute; SR 关掉声音 / 打开声音) · **结束** / **End** quiet text **right** (SR 结束行程 / End trip; → End-trip sheet). Rows that join the band when present, in order: sharing pill, re-route banner (H11), resume voice bar (archive §6c.6). Never more than one banner row.
2. **Step card** (§3.3), full height.
3. **看地图** / **Show map** — quiet 56 row (map icon) → M.

Voice speaks each step's long-form headline once at step start (archive §6c.14 lines and the walk/wait/ride lines of archive §6 H5); **再说一遍** repeats it. Haptics per archive §6c.13. Live regions per archive §6c.

| Step | Instruction (long / short at big-text) | Line 3 | Card body | Step action |
|---|---|---|---|---|
| **walk** to a bus stop ★ | **走到这个巴士站** / **Walk to this bus stop** · short **走到巴士站** / **Walk to the stop** | **还有 120 米 · 2 分钟** / **120 m to go · 2 min** (big-text: `还有 120 米`) | `pole` sign card (her service lit; others dropped at big-text) | — |
| walk (turn / generic) | **往左转，走到 {sign}** / **Turn left, then walk to {sign}** · short **往左转** / **Turn left** (engine turn text, archive keys) | as above | sign card if the target is a stop/station, else none | — |
| **heading** (walk, compass reliable) | as walk | as walk | a 96 px `c-surface` disc with a 48 px arrow pointing the way relative to the phone, beside the line **朝箭头的方向走** / **Walk the way the arrow points** (`label`). Hidden when the compass is unreliable, she is still, or reduce motion is on (then no rotation: hidden). Never a full compass rose. SR: not announced (visual aid only). | — |
| **wait-bus** ★ | **在这里等 [139] 号巴士** / **Wait here for bus [139]** · short **等 [139]** / **Wait for [139]** | arrival chip (archive §6d.1 states; the minutes in the `count` role) + load tags | `pole` sign card ("你会看到这个牌子：") | **我上车了** / **I'm on** |
| **bus arriving** | **[139] 号巴士快到了** / **Bus [139] is almost here** | chip `here`: saffron, **看清楚车头的号码，再上车。** / **Check the number on the front before you get on.** | sign card stays | **我上车了** (primary 80 while `here`) |
| **wait-train** | **在月台等 [NS] 往 Marina South Pier 方向的地铁** / **Wait on the platform for the [NS] train towards Marina South Pier** · short **在月台等地铁** / **Wait for the train** | **下一班大约 3 分钟** when known, else none | `platform` sign card | **我上车了** |
| **ride-bus** ★ (on board) | **坐着就好** / **Sit back** | **还有 4 站** / **4 stops to go** (`count`) | **下一站：Opp Shaw Plaza** / **Next stop: Opp Shaw Plaza** (`hero`) · **下车前我会提醒你。** / **I'll tell you before your stop.** (`body`, dropped at big-text) · a vertical stop list (max 5 rows visible: done stops ink-2, current a 6 px primary-soft halo, her stop the saffron dot + its name) | **我下车了** / **I got off** |
| **ride-train** | **坐着就好** | **还有 3 站** | **下一站：Newton · 纽顿 NS21** (T7 rule) + stop list; exit hint line **出站时走 [B] 出口** / **Use Exit [B] when you leave** (archive §6d.5) | **我下车了** |
| ride-train, no location | **坐着就好** | **约 还有 3 站** / **About 3 stops to go** | **地下没有位置。车停时，看一看站名。** (archive §6c.12) + dashed current dot | **我下车了** (primary 80) |
| **transfer** ★ | **换车：走到 [CC] 环线月台** / **Change: walk to the [CC] Circle Line platform** · short **换车：去 [CC] 月台** / **Change to [CC]** | **跟着 [CC] 的牌子走，大约 3 分钟。** (big-text: **大约 3 分钟**; the step number drops its 换车 · prefix) | `change` sign card; sub **不用出闸门。** / **You don't need to go out through the gates.** (or the out-of-system line, archive §6d.6) | — |
| **exit** (leave the station) | **从 [B] 出口出来** / **Use Exit [B]** | **还有 200 米 · 3 分钟** | `exit` sign card; **出了闸门，找写着 B 的牌子。** / **After the gates, look for the sign marked B.** (landmark line when the table has one) | — |
| **last-walk** | **走到 陈笃生医院** / **Walk to Tan Tock Seng Hospital** · short **走到医院** (category word) | **还有 80 米 · 1 分钟** | `dest` sign card (saffron plate with the zh + en name) | — |

- **Manual mode / weak location / notes:** archive §6c.7, §6c.10–6c.12, §6h.3 A5, §6h.4 B3, §6f.5 leaf chip, §6e.3 help note — the notes sit at the top of the card; the leaf chip joins the step-number line.
- **Big-text:** step number without ETA; short instruction; line 3 without minutes; sign card with only her service / one line tag; 再说一遍 hero and the step action above the fold on 360×740; 上一步/下一步 stack; 看地图 may fall below the fold.
- **Back →** End-trip sheet (copy archive §6: 要结束这次行程吗？ … **继续行程** primary 80 / **结束行程**). Back again keeps the trip.
- Baselines: `H5-walk`, `-heading`, `-turn`, `-waitbus`, `-busarriving`, `-waittrain`, `-ridebus`, `-ridetrain`, `-mrtestimate`, `-transfer`, `-transferout`, `-exit`, `-lastwalk`, `-manual`, `-note-{offline,weak,wakelock,novoice,notify,help}`, `-sharing`, `-85`.

### H6 Get off at the next stop ★ (state of ride)

The whole step card turns **saffron** (`c-saffron`, `on-saffron`), bell glyph 64 px in an ink disc (swings; static at reduce motion). Order: **下一站下车** / **Get off at the next stop** (`alert`) → **请现在按铃** / **Press the bell now** (`hero`; train: **车门开了就下车** / **Get off when the doors open**) → the sign card of her stop drawn inverted (ink plate, paper text) under **窗外会看到这个牌子：** / **You'll see this sign outside:** → spacer → **知道了** / **OK, got it** (ink fill, saffron text, 80). 再说一遍 stays as a secondary 56 under it. `role=alertdialog`, haptic `getoff`, voice and escalation unchanged (archive §6c.1). Big-text: alert 1.75 rem; sign card one line. Back → End-trip sheet (alert stays). Baselines `H6-bus`, `H6-train`, `H6-85`.

### H6b Get off now ★

The kept signature (audit "keep"): full ink takeover `#23201B` with saffron type and the 10 px saffron edge ring (breathing; static at reduce motion), top bar stays (帮忙 paper pill, 结束 in `#F2ECE3`). **到站了，请下车** / **This is your stop. Get off now** (`alert`, 2 lines) → sign card in saffron (`Tan Tock Seng Hosp` + `窗外会看到这个牌子` caption) → the bus/train line: **车停稳了再站起来，慢慢下车。** / **Wait until the bus stops, then get off slowly.** · train **车门开了就下车，小心空隙。** / **Get off when the doors open. Mind the gap.** → spacer → **知道了** (saffron fill, ink text, 80, check icon), sticky at the bottom at big-text. Copy, moments, escalation, SR, testids: archive §6c.1. Baselines `H6b-bus`, `H6b-train`, `H6b-rm`.

### H11 Off route

- `searching` / `found`: banner row in the top band (jade rule), copy changed so it never points at a map (audit H11): **没关系，你走了另一条路。我在帮你找新的路…** / **That's okay, you took another way. I'm finding a new way for you…** → **找到了新的路。先{first instruction short}。** / **Found a new way. First, {first instruction short}.** (e.g. 先走到 Blk 84 巴士站 / First, walk to the Blk 84 bus stop). The step card updates to the new first step at the same time. Auto-dismiss 4.2 s. Haptic `gentle` → `confirm`. Voice: both lines.
- `failed` / `offline`: trip note on the card (archive §6c.8) with the copy changed from "follow the line on the map" to: **暂时找不到新的路** / **No new way found yet** · **可以问问身边的人，或者给司机看地址。** / **You can ask someone nearby, or show a driver the address.** (offline: **没有网络，现在不能找新的路** · **网络回来后我会再找。** / **No internet, so I can't find a new way now** · **I'll try again when you're back online.**) Buttons: **给司机看地址** (secondary 56) · **打给{fam}** (jade 56, when a contact exists) · **打 995** (danger outline, last). Voice lines change accordingly.
- Back → End-trip sheet. Baselines `H11-searching`, `-found`, `-failed`, `-offline`.

### H12 Arrival ★ (+ variants)

Full screen, `c-canvas`. The seal moment (archive §2), seal size `min(40vw, 28vh)` (viewport, not text: audit H12). **到了** / **You're here** (`arrival`, one line; the exclamation stays: **到了！** / **You're here!**) → the destination `plate--sun` → **用了 23 分钟** / **Took 23 min** (`body`) → **你做得很好** / **Well done** (`hero`), always above the fold.
- Sharing: jade-soft line **{fam} 的页面会显示你到了** / **{fam}'s page shows you've arrived**. Not sharing, with a contact: secondary **告诉{fam}我到了** / **Tell {fam} I've arrived** (archive §6e.1 one-off) → tick **已经准备好给 {fam} 的信息** / **Message ready for {fam}**.
- Hero **完成** / **Done** (80) → H1. Quiet **回家的路** / **Route home** → H3 to Home (hidden when the destination is Home).
- **Home variant** (destination = Home; audit opportunity 5): title **到家了** / **You're home**; the plate shows 家; the secondary becomes **告诉{fam}我到家了** / **Tell {fam} I'm home** (jade 56) when not sharing; no 回家的路.
- **Waypoint G3:** archive §6c.5 (到了 {name}！ · 继续下一段 / 在这里结束), restyled; the next place as `plate--row`.
- Big-text: arrival 1.6 rem; seal ≤ 16vh; "用了 23 分钟" is dropped; "你做得很好" and **完成** above the fold on 360×740.
- Back → H1 (stack replaced). Baselines `H12-shared`, `-notshared`, `-home`, `-rm`, `G3-waypoint`.

### G1 Pocket view

Archive §6c.2 unchanged in behaviour and copy (black `c-pocket`, glyph in dark `c-primary` `#F0A585`, 10.43 : 1; line and count in dark `c-ink-2`, 12.44 : 1; **打开** / **Show** 80 px outlined; Lexend numerals). Adds nothing. Baselines `G1-walk`, `G1-ride`, `G1-muted`.

### Sharing indicator (in the top band)

The sharing pill (archive §6e.1 states `sharing / paused / help / arrived`) is a full-width row under the bar row: `c-jade-soft`, blinking jade dot, **正在分享给 美玲** / **Sharing with Mei Ling**, chevron → P1 sharing sheet. At big-text it is one line (name truncation is not allowed: it wraps). Baseline `H5-sharing`.

### M Map view (on demand)

From **看地图** (H5) or H3 (overview). Full screen; the map fills it (OneMap tiles, follow-me heading-up in guidance, fitted north-up from H3), puck at 66 % down, saffron destination dot, route line. Overlays only: a top band with the current instruction short form (`hero`, `c-canvas`, `e-1`) and **关上地图** / **Close map** (secondary 56, `close` icon + text) on the right; bottom-left the C1-A credit (archive §6g.1); bottom-right **跟着我** / **Follow me** ⇄ **看全程** / **Whole trip** (secondary 56 with text, not an icon-only round button, audit H5). The get-off alerts, arrival and off-route break through and close the map view. Back → H5 / H3. Baselines `M-guide`, `M-overview`.

### G-all All steps (sheet)

From tapping the step number. Title **全程** / **The whole trip** · the §3.6 timeline with the current step highlighted (primary-soft halo, `label` **现在** / **Now**) and done steps in ink-2 · ETA line `大约 11:56 到` · ✕. Back → H5. Baseline `G-all`.

---

### H9 Help ★ (sheet)

Title **别担心，我来帮你** / **Don't worry, I'm here to help** (the best headline in the app, kept) + ✕ (56). Three big buttons (§3.7):
1. **打给{fam}** / **Call {fam}** — `.hb.call` jade 96 → `tel:` (help status rules archive §6e.3). No contact: **加一个家人的电话** / **Add a family phone number** (jade 96, `plus`) → P4.
2. **给司机看地址** / **Show the driver** — 80 → H10 (on a trip: 去目的地 tab; else 我的家).
3. **我在哪里** / **Where am I** — 80 → H10w.

Then quiet **更多帮忙 ›** / **More help ›** → H9m, then **打 995** / **Call 995** (danger outline 56, last) → 995 confirm.
- Sub-lines are **gone** from the buttons (audit: three screens of scrolling); SR names keep them ("打给美玲，女儿，一按就打" / "Call Mei Ling, daughter, one tap").
- Big-text: no icons; titles one or two lines; all three + 995 fit on 360×740 @200 % without scrolling inside the sheet.
- Haptic `tick` on open. **Back →** the screen underneath. Baselines `H9-trip`, `-home`, `-nocontacts`.

### H9m More help (sheet, replaces H9)

Title **还可以这样帮你** / **Other ways I can help**. `.hb.plain` rows (80):
- On a trip: **帮我重新找路** / **Find my way again** (`redo`) → re-plan (H11 found). Not on a trip: **带我回家** / **Take me home** (`home`) → H3 to Home.
- **让家人看到我在哪里** / **Let family see where I am** (`share`, jade-soft disc; only while nothing is shared; archive §6e.3 item 4b behaviour and messages; offline sub **需要网络**).
- **打给别的家人** / **Call someone else** (`family`) → P3 in call mode (only with 2+ contacts).
- On a trip: **看全程** / **See the whole trip** → G-all.
- ‹ **返回** (secondary 56) → H9. **Back →** H9.

### 995 confirm (sheet)

Copy archive §6e.3: **要打 995 吗？** · **995 是救护车和消防。** · **拨打 995** (the only `c-danger` fill, `on-danger`, 80) · **不用了** / **No, go back** (secondary 80, equal size). Back = No. Baseline `H9-995`.

### Help-only and help notes

Archive §6e.3, restyled: saffron-soft banner on Home / trip note on the step card, **{fam} 的页面显示你需要帮忙。** + **我没事了** / **I'm okay now** (secondary 56). Toasts unchanged.

### H10w Where am I (screen)

New dedicated screen (was a driver-card tab, audit H10). Bar ‹ 返回 · 帮忙. Title **你在这里** / **You are here**. A `c-surface` `r-xl` card with the nearest address as a `plate--answer`: zh estate/landmark name when known, `Blk 84 Toa Payoh Lor 4`, `[TOA PAYOH] [310084]`; caption **大概在这附近，相差 {m} 米以内** / **Around here, within {m} m** (accuracy, rounded to 10). Buttons: hero **给司机看** / **Show the driver** (→ H10 `here`) · **把我的位置发给{fam}** / **Send my location to {fam}** (jade 56; archive §6e.3 message `我在这里：{address} {maps link}`) · quiet **看地图** → M centred on her.
- States: locating (state panel line **我在找你的位置…** / **Finding where you are…**), no fix (**现在找不到你的位置** / **I can't find where you are right now** + **再试一次** / **Try again** + **给司机看家的地址** / **Show the driver your home address**), offline (last known address with caption **这是 {time} 的位置。** / **This was where you were at {time}.**, archive §6f.6).
- Back → H9. Baselines `H10w-here`, `-locating`, `-nofix`, `-offline`.

### H10 Show the driver ★

The driver card (§3.8), full bleed, always white, fitted. Under the card a **switch row** of two secondary 56 buttons naming the *other* two cards: on 去目的地 → **我的家** / **My home** · **我在哪里** / **Where I am**; on 我的家 → **去目的地** / **Where I'm going** (trip only) · **我在哪里**; on 我在哪里 → the other two. Lead line per card: dest/home **请载我到 · Please take me to**; here **我在这里 · I am here**.
- Rotate hint (`caption`, `rotate` icon, first time per session only): **转过来，字会更大** / **Turn the phone for bigger text**.
- Taxi hand-off below the fold (archive §6e.6 buttons and caption, unchanged).
- States: no postal (street only; fills in quietly when online, archive §6i.4); no Home (**还没设好你的家** / **Your Home isn't set yet** + **设好你的家** → H2 set-home); offline here (last known, caption as H10w).
- SR: the card is read as one block: "请载我到，Tan Tock Seng Hospital，11 Jalan Tan Tock Seng，Singapore，邮区 3 0 8 4 3 3，陈笃生医院".
- **Back →** H9 (or H10w). Baselines `H10-dest`, `-home`, `-here`, `-nohome`, `-offline`, `-landscape`.

---

### P1 Share my trip

Sheet. Copy and behaviour archive §6e.1 unless noted. Order changed (audit share): **the person and the button first, the explanation under the button.**
1. Title **让家人知道你在哪里** / **Let family see where you are**.
2. **Choose:** contact rows (avatar initial on `c-ride`, name `hero`, relation `caption`, radio check), first preselected; **别的人** / **Someone else** last. No contacts: **加一个家人的电话** row (→ P4).
3. Hero **用 WhatsApp 发给 {fam}** / **Send to {fam} by WhatsApp** (jade 80; Someone else: **用 WhatsApp 发送** / **Send by WhatsApp**).
4. The honest sentence (`body`, ink-2): **{fam} 会看到你在哪里、大约什么时候到。你到了 30 分钟后会自己停止。** / **{fam} will see where you are and about when you'll arrive. It stops by itself 30 minutes after you arrive.**
5. Secondary 56: **发短信** / **Send a text message** · **用别的方式发** / **Send another way** (where supported). Quiet: **复制链接** / **Copy link** · **看看家人会看到什么** / **See what family will see** (→ V preview).
6. Lock line (`caption`, lock): **只分享这一次的行程。我们不会保存你的位置。** / **Only this trip is shared. We don't keep your location.**
- **Preparing / failed / sent toast / message text / pill states / sharing sheet / stop / expiry:** archive §6e.1 (sharing sheet title **正在分享给 {fam}**; **停止分享** one tap; toasts unchanged).
- **Ended** (pill removed): toast `已经停止分享。{fam} 现在看不到你了。` / `Sharing stopped. {fam} can't see you now.`; expiry toast + **再分享一次** / **Share again**.
- Big-text: avatars hidden; the hero visible without scrolling with one contact; the explanation may fall below.
- **Back →** the screen underneath. Baselines `P1-choose`, `-nocontacts`, `-preparing`, `-failed`, `-sent`, `-sheet-sharing`, `-stopped`, `-expired`.

### V Family viewer `/t/:id` ★ (standalone public page)

B gives the family a **plain sentence plus a stop list**, then the map (audit V). Rules unchanged from archive §6e.2 (language toggle, OS theme, no app chrome, OG tags generic, polling/WebSocket, live regions, haptics, stays at 100 %, privacy link L8).

**Phone (< 1000 px), top to bottom:**
1. Header 60 px: seal 32 + **怎么去?** (device CJK 600) · **English** / **中文** (56). The last-updated line sits on the right of the header row when it fits, else under it: **1 分钟前更新** / **Updated 1 min ago** (`caption`, live dot).
2. **Status sentence** (`title`, `h1`): **妈妈在 [139] 号巴士上，还有 3 站** / **Mum is on bus [139], 3 stops to go**.
3. **ETA** (`hero`): **大约 11:54 到 陈笃生医院** / **Arriving at Tan Tock Seng Hospital about 11:54** (还有 9 分钟 / 9 min to go in `caption` beside it). (Audit: no stray space, not stiff.)
4. **Progress list** (`.stops`, `c-surface`, `r-xl`): what she is doing, as a stop/step list — start stop, `经过 2 站` / `2 stops passed`, **现在：Novena Ville** / **Now: Novena Ville** (primary dot with halo), `还有 2 站` / `2 more stops`, the destination with the saffron dot. Walk/wait states show the step list instead: `走路去 Blk 79 巴士站` → `等 [139]` → `坐 [139]` → `到 陈笃生医院`, current highlighted. Needs the structured `step` (API ask, archive §6e.9); until then the list shows only the current `stepText` + the destination.
5. Hero **打给妈妈** / **Call Mum** (jade 80; only with a number).
6. **看地图** / **Show map** (secondary 56) — expands the map card inline (300 px, puck + saffron destination dot, auto-fit, C1-A credit; the 56 px locate button after panning). Open by default when the share has destination coordinates and the viewport is ≥ 700 px tall; otherwise closed (the sentence is the message).
7. Footer: **分享会在 12:24 自己停止** / **Sharing stops by itself at 12:24** · **怎么去? 不会保存任何人的位置。** · **隐私说明** · **这是什么？**.

**Desktop (≥ 1000 px):** left column 440 px: 1–5 + footer; right: the map always shown, fitted to puck + destination (audit V low), `r-xl`, 24 px margin. The call card sits at the top of the left column under the ETA (audit).

**States** (sentence · below): copy archive §6e.2 table for `loading`, `waiting`, `walk`, `wait`, `bus`, `train`, `help`, `helpcleared`, `arrived`, `nosignal`, `ended`, `endedArrived`, `endedOk`, `full`, `expired`, `invalid`, `offline`, with these 2.0 changes: the ETA line uses the item-3 wording (`大约 {t} 到 {dest}`); `help` keeps the saffron panel with the ink call button (the panel replaces items 2–3; list and map follow); `nosignal` greys the current dot (dashed ring) in the list; `arrived` shows the jade check disc and the whole list done.
- 200 %: one column; the call hero moves up, directly under the ETA (CSS `order`, DOM order unchanged for SR); the progress list keeps only the first stop, now, the remaining count and the destination; no horizontal scroll.
- Baselines: `V-{state}-{light|dark}-{390|1440}-{zh|en}` for all states + `-200` at 390 for `bus`, `help`, `nosignal`.

### P3 / P4 Family contacts · P5a / P5b caregiver setup · W `/setup`

Restyled to 2.0 tokens; copy, fields, validation, toasts and flows archive §6e.4 (P3 list, P4 add/edit, remove confirm) and §6e.5 (P5a QR, P5b review, W page). Changes:
- P3 rows: avatar (`c-ride`), name `hero`, relation + number `caption`, call (jade 56 round) and edit (56 round) buttons; big-text: number dropped from the visible row (kept in SR), buttons wrap under the name.
- P5b places show as `plate--row`s; the dock hero **好，用这些** / **Yes, use these** (80).
- W: Lexend self-hosted; the size control offers 85/100/125/150/200 % (default 125 %, archive §6f.11); place entries render the plate preview as the family types.
- Back targets unchanged. Baselines `P3-list`, `P3-empty`, `P4-add`, `P4-edit`, `P4-invalid`, `P5a-code`, `P5a-expired`, `P5b-review`, `W-form`, `W-sent`, `W-expired` (+ 1440).

---

### S Settings home ★

The 1.x Settings was ~6 screens of radio rows at 200 % (audit). 2.0 Settings is a **short list of big rows**; each opens one subpage (a screen, history entry). Nothing is chosen on the home list itself.

Bar **‹ 返回** (→ H1). Title **设置** / **Settings**. Update bar (L3 / D1) on top when waiting. Then `.row`s (80 px, disc + name + current value as `caption` sub, dropped at big-text):

| Row | zh / en | Value (sub) | → |
|---|---|---|---|
| 1 | **我的名字和家** / **My name and Home** | `林阿姨 · 家：Blk 79` / `Auntie Lin · Home: Blk 79` | S-me |
| 2 | **常去的地方** / **My places** | `4 个地方` / `4 places` | S-places |
| 3 | **家人** / **Family** | `美玲、志明` / `Mei Ling, Zhi Ming` (or `还没加` / `None yet`) | S-family |
| 4 | **字的大小** / **Text size** | `标准 100%` | S-size |
| 5 | **语言** / **Language** | `中文` | S-lang |
| 6 | **白天和夜间** / **Light and dark** | `跟手机` / `Same as phone` | S-colour |
| 7 | **声音和震动** / **Voice and vibration** | `声音开 · 震动开` / `Voice on · Vibration on` | S-sound |
| 8 | **怎么走比较好** / **How I like to travel** | `走路最少` / `Least walking` | S-route |
| 9 | **更多设置** / **More settings** | — | S-more |
| 10 | **隐私说明** / **Privacy** | — | L1 |
| 11 | **关于** / **About** | `版本 2.0.0` / `Version 2.0.0` | L2 |

- The web Get-the-app card (archive §6h.8 D2) moves to the **end** of S-more as a quiet row **下载安卓版** / **Get the Android app** (never a primary button; audit #9).
- Big-text: names only, discs hidden; rows 1–4 above the fold on 360×740.
- SR: rows "字的大小，现在是标准 100%" / "Text size, now Standard 100%".
- **Back →** H1. Baselines `S-home`, `S-home-update`.

### S subpages

Every subpage: bar ‹ 返回 (→ S) · title · content · changes apply at once (no Save) unless a field is edited (then dock hero **保存** / **Save**, 80). Back target = S unless noted.

**S-me 我的名字和家.** Two `.row`s: **称呼** / **Name** (value or `没有设` / `Not set`) → name sheet (archive §6b F6: 保存 / 删除称呼) · **家** / **Home** (address as `plate--row`, or `没有设`) → home sheet: **换个地址** / **Change address** (→ H2 set-home) · **删掉家** / **Remove Home** (→ confirm **要删掉家吗？** / **Remove your Home?** · **回家** 会不见，可以再设。/ "Take me home" will be gone until you set it again. · **删掉** / **Remove** (secondary) · **不用了** / **Keep it** (primary 80)). Baselines `S-me`, `S-me-home`.

**S-places 常去的地方 (places editor; QA-78).**
- Lead **家总是排在第一个。最多可以存 6 个地方。** / **Home is always first. You can save up to 6 places.**
- Home row first (plate, `home` disc; tap → S-me home sheet).
- Each place a `c-surface` `r-l` card: label (`hero`, e.g. 诊所) + the place `plate--row`, then a row of 56 px buttons: **改名字** / **Rename** · **↑** · **↓** · **删掉** / **Remove** (`trash`). (SR: 往前移：{name} / 往后移：{name} / 删掉：{name}.) ↑ disabled first, ↓ last (archive §6c.3 rules). Big-text: buttons wrap two per row.
- Tip line (`caption`, ink-2): **在首页按住一个地方，也可以改名字或删掉。** / **On Home, press and hold a place to rename or remove it.**
- Dashed **加一个地方** / **Add a place** (80, `plus`) → H2 add-place; at the cap `最多 6 个地方` / `Up to 6 places`.
- Rename sheet: title **改名字** / **Rename** · field **名字** / **Name**, placeholder **比如：诊所** / **e.g. Clinic** · hero **保存** / **Save**.
- Remove confirm: **要删掉“{label}”吗？** / **Remove "{label}"?** · **以后可以再加。** / **You can add it again later.** · **删掉** / **Remove** (secondary 56) · **不用了** / **Keep it** (primary 80). Toast `删掉了` / `Removed`, haptic `confirm`.
- Long-press menu on Home (H1) uses these same sheets.
- Baselines `S-places`, `-max`, `-rename`, `-remove`, `H1-placemenu`.

**S-family 家人.** = P3 list (archive §6e.4), plus quiet **让家人帮我设置** / **Let family set it up for me** → P5a, and the two privacy switches that belong to family: **我的电话号码** / **My phone number** and **分享时让家人打给我** / **Let family call me when I share** (archive §6f.7). Baseline `S-family`.

**S-size 字的大小 ★.** The F1-size pattern: live preview card (`早上好，林阿姨` / `今天想去哪里？`) + **大一点** / **小一点** + `现在：{name} {n}%`, plus all five options as a stacked radio list under it for direct choice (SR names archive §6f.11). 85 % caption as F1. Home has **no** AA button in 2.0 (audit #7), so there is no AA cycle; this page and F1 are the only places. Baselines `S-size-{85,100,200}`.

**S-lang 语言.** Two 80 px radio cards **中文** · **English** (own language each). Re-renders at once. Baseline `S-lang`.

**S-colour 白天和夜间.** Radio rows **跟手机** / **Same as phone** (default) · **白天** / **Light** · **夜间** / **Dark**, each with a tiny swatch (canvas + ink + primary). Baseline `S-colour`.

**S-sound 声音和震动.** Switch rows: **说话提醒** / **Voice reminders** (on) + secondary 56 **试听** / **Test voice** (speaks **你好，我会这样跟你说话。**; no-voice caption + link archive §6c.11) · **震动提醒** / **Vibration** (on; sub **下车时震得最长。** / **The longest buzz means get off.**). Baseline `S-sound`, `S-sound-novoice`.

**S-route 怎么走比较好.** Radio rows **走路最少** / **Least walking** · **换车最少** / **Fewest changes** · **最快** / **Fastest** (the H3b setting; sub **找路时先给你这一条。** / **I'll show you this one first.**). Switch rows (archive §6d.2, §6d.8, M3): **我用轮椅或助行器** / **I use a wheelchair or walker** · **我有乐龄卡** / **I have a senior concession card** · **少走楼梯，用电梯** / **Fewer stairs, use lifts** (sub as archive §6b F6). Baseline `S-route`.

**S-more 更多设置.** Section-labelled rows (56+), in order:
- `看` **画面动作** / **Screen motion**: radio **跟手机** / **Same as phone** · **少一点** / **Less** · **正常** / **Normal** (replaces the double negative 减少动画 开/关, audit).
- `出门` **省电模式** / **Battery saver** → sheet (archive §6f.5 copy, unchanged).
- `手机` (native only, archive §6h.10): **让手机别关掉怎么去** / **Keep 怎么去 running** (→ B1) · **通知** / **Notifications** (+ DND caption) · **位置权限** / **Location permission**.
- `记录` **清除最近去过的地方** / **Clear recent places** → confirm: **要清除最近去过的地方吗？** / **Clear your recent places?** · **常去的地方不会删除。只会清除这部手机上的记录。** / **Your saved places stay. This only clears the list on this phone.** (QA-78) · **清除** / **Clear** (secondary 56) · **不用了** / **Keep them** (primary 80). Nothing to clear → row value `没有记录` / `Nothing to clear`, `aria-disabled`.
- `隐私` **发送匿名错误统计** / **Send anonymous error counts** switch (archive §6f.7 copy, default on, **详细** link) · **清除所有资料** / **Delete all my data** → sheet (archive §6f.1 fact 1 copy: 家、常去的地方、家人电话、设置和暂存的地图都会从这部手机上删掉。如果正在分享，会先停止。; **全部删掉** / **Delete everything** secondary · **不用了** primary 80).
- `这个应用` **安装到主屏幕** / **Add to home screen** (web, not standalone; → install sheet, archive §6b F6) · **报告问题** / **Report a problem** (→ report sheet, archive §6b F6) · **下载安卓版** / **Get the Android app** (web on Android only; → `/android`; quiet, last).
- Caption at the bottom: `版本 {v}` / `Version {v}` (native: the D1 version row).
- Baselines `S-more`, `S-more-native`, `S-clear`, `S-deleteall`, `S-battery`.

---

### L2 About

Order: seal 72 + live wordmark + **版本 {v}（{date}）** → sample-mode banner (saffron-soft, archive §6f.2 copy, preview only) → **地图和数据** / **Maps and data** card (OneMap logo + exact attribution lines, LTA licence line with link, data date: archive §6f.2, unchanged) → **你的隐私** one line + row **隐私说明** → row **报告问题**. **No open-source licences screen or link** (owner). Back → S. Baselines `L2-live`, `L2-sample`.

### L1 Privacy `/privacy`

Standalone page and in-app route, layout archive §6f.1 with 2.0 tokens: title, lead, "一眼看懂" glance card (three rows, 48 px `c-surface-2` discs), five `h2` sections, contact line, footer. **All text unchanged** (archive §6f.1 + §6g.5 keys `pv_*`, notice n = 2). Lexend is served from our own site, so no new party is involved and the notice is **not** bumped. Back → caller; standalone without history → **打开 怎么去?** / **Open 怎么去?** quiet link (audit: not an underlined persimmon link above the title; it is a normal secondary 56 button at the top). Baselines `L1-top`, `L1-full`.

### WA `/android` page

Archive §6h.9 structure, copy and states unchanged; restyled to 2.0 tokens (Lexend self-hosted, rice paper, tea-clay Download hero 80, jade-rule Play Protect card, saffron-rule uninstall card). Desktop QR card unchanged. The page keeps serving the current APK. Baselines `WA-{ready,from,unavailable,ios}-{390,1440}`.

### L3 Update bar and What's new 2.0

- **Update bar:** archive §6f.3 states and copy, shown on H1 and S only, never during a trip.
- **What's new 2.0** (sheet, once per device after updating to 2.0.0, never during a trip; flag `whatsnew.v2`; replaces the 1.0 sheet):
  - Title **怎么去? 换了新样子** / **怎么去? has a new look**
  - Three rows (48 px `c-surface-2` discs):
    1. `mic` — **按大按钮，说出要去的地方。** / **Tap the big button and say where you want to go.**
    2. `check` — **一次只给你看一个地方、一条路。** / **One place and one way at a time.**
    3. `bus` — **带路时会画出你要找的牌子。** / **On the way, I show you the sign to look for.**
  - Line (`caption`): **你的家、常去的地方和家人电话都还在。** / **Your Home, places and family numbers are all still here.**
  - Hero **知道了** / **Got it** (80). Back = Got it.
  - Family members who set the phone up may also see it on `/setup` (W) as a one-line note **怎么去? 2.0 换了新样子，用法一样。** / **怎么去? 2.0 looks new and works the same.** (shown for 30 days).
- Baselines `L3-bar-home`, `L3-updating`, `L3-slow`, `L3-whatsnew2`.

### C1 / C2 native screens, G4 resume, G7 voice help

Restyled only, copy unchanged: C1 no Chinese voice (archive §6h.5), C2 WebView too old (§6h.6; static inline block, its own inline tokens updated to 2.0 values), G4 resume toast and voice bar (§6c.6), G7 voice help sheet (§6c.11), B1–B3 battery guide (§6h.4, brand steps and pictures unchanged). Baselines as archive with the `v2-` prefix.

### X1 Not found (any unknown path)

State panel: icon `info` · **找不到这一页** / **We can't find this page** · **可能是链接不完整。** / **The link may be incomplete.** · hero **回到首页** / **Go to Home** (→ `/`, replace). Back → browser history. Baseline `X1`.

### Toasts (complete list)

Unchanged copy (archive §6b F5, §6c.6, §6d, §6e, §6h): `updated`, `offline`, `online`, `busy`, `home-set` 设好了！, `cleared` 已经清除了, `installed`, `copied`, `report`, `resume`, link copied, link sent, sharing stopped, help cleared, saved 存好了, removed 删掉了, new way ready 换好路了, line normal again, Chinese voice ready, location granted, near home, near destination. New in 2.0: none.

### N Notifications (native app; copy unchanged)

Channels, layouts, step short texts, re-buzz and lock-screen rules: archive §6h.7, unchanged in 2.0 (the APK is not rebuilt). Summary for reference:

| Kind | Title zh / en | Text zh / en |
|---|---|---|
| Ongoing trip | step short text (走到 {sign} · {m} 米 / 等 {bus} 号巴士 · {sign} / 坐 {bus} 号 · 还有 {n} 站 / 坐地铁 {code} · 还有 {n} 站 / 换车 · 去 {code} 月台 / 快到了 · 还有 {m} 米 / 我在帮你找新的路…) | 下车前我会提醒你。/ I'll tell you before your stop. (ride) · 跟着屏幕走就好。/ Just follow the screen. |
| Get off next | **下一站下车** / **Get off at the next stop** | `{stop sign}` · 请现在按铃 / Press the bell now (train: 车门开了就下车) |
| Get off now | **到站了，请下车** / **This is your stop. Get off now** | `{stop sign}` · 车停稳了再站起来 (train: 小心空隙) |
| Off route | **没关系，你走了另一条路** / **That's okay, you took another way** | 打开怎么去，看新的路。/ Open 怎么去 to see the new way. |
| Arrival | **到了！** / **You're here!** | 你做得很好。行程结束了。/ Well done. Your trip has ended. |
| Share ended | **已经停止分享** / **Sharing has stopped** | 家人现在看不到你的行程了。/ Family can't see your trip now. |

No destination, home address, contact name or coordinates in any notification (D33).

---

## 5. Entry-point parity (1.x → 2.0)

Every 1.x screen or state exists in 2.0 at the same or an easier entry point.

| 1.x | 2.0 | Entry points |
|---|---|---|
| F1 3 pages | F1 4 pages (lang, size, name, home) | first launch |
| H1 tiles, location pill, AA, EN/中, help row, 带我回家 dock, recent trips | H1 rows; From moved to H3; AA → S-size; language → S-lang / F1; help row → the **帮忙** pill in the Home bar (as on every screen); 回家 row; recent trips → H2-list Recent | H1 |
| H2 list | H2-voice (one at a time) + H2-list (3 rows) | voice hero, 打字找地方, field mic, modes |
| H3 3 cards | H3 best + H3a others + H3b options | H2, H1 rows, Recent |
| H4 trip overview | removed for single trips (H3 starts; map via 看地图; tell family on H3); H4j kept for journeys | — |
| H5 map + bottom card | H5 full-height step card + M map view | 就走这条, resume, stale |
| H6 / H6b / G1 / H11 / H12 / G3 | same frames, restyled; H11 copy no longer map-based; H12 Home variant | — |
| H9 5 rows | H9 3 + H9m more + 995 | 帮忙 on every screen |
| H10 tabs | H10 card + switch row; H10w where-am-I screen | H9, H11 failed, H3 none |
| H7/P1, pill, sheet | P1 reordered | H3 quiet row, H5 pill, H9m, H12 |
| V, W, P3–P5 | same, restyled; V adds progress list | links |
| F6/L7 Settings groups | S home + 9 subpages | 我 on H1 |
| L1, L2, L3, L4, L5, L6, WA, A/B/C/D/N | same copy, restyled | unchanged |

**Help on Home:** the 1.x help row (a full card) becomes the ink **帮忙** pill in the Home bar, the same control as on every other screen.

## 6. Parity checklist (prototype ↔ build)

- [ ] Tokens identical to §1 (`tokens.css`); no Atkinson, no 700/900 weights, Lexend self-hosted, no font request to a third party.
- [ ] Every text pair AAA in both themes (rendered-text audit, BUILD-NOTES §6).
- [ ] Big-text rules (§1.3) on every frame: hero above the fold on 360×740 @200 %; no horizontal scroll at 320; nothing truncates.
- [ ] Every place name is a plate (zh + sign English + codes); no English-only result in the zh UI when a zh name exists (QA-80).
- [ ] Voice search = one at a time; typed = 3-row list; Back from H2-voice → H1.
- [ ] H3 shows one route with words, never bare numbers; H3a ≤ 3; pick honours S-route.
- [ ] Step card order: step no. → instruction → distance → sign card → 再说一遍; no map behind it; 帮忙 top-left, 结束 top-right.
- [ ] Sign cards only from real data (stop code + services, exit table, towards); nothing guessed.
- [ ] Driver card fits the screen at every text size; postal code above the fold.
- [ ] Banners are one sentence; one banner at a time.
- [ ] Haptic names are the six; get-off and arrival moments unchanged.
- [ ] Long-press place → menu, and the same actions in S-places.
- [ ] Clear-recents confirm says 常去的地方不会删除.
- [ ] No open-source licences screen; no "AI / 智能 / Claude" in the app UI.
- [ ] Never-during-a-trip list (§4.0) holds.

## 7. Baseline naming

`v2-{frame}-{state}-{light|dark}-{85|100|200}-{zh|en}.png` (390×844 DPR 2); ★ frames also `-360-200`; V/W/WA also `-1440`. 1.x baselines (`H*`, `M*-*`) are retired when the 2.0 suite lands; QA keeps the 1.x set until the 2.0 gate passes.

## 8. Assets

See BUILD-NOTES §5: Lexend woff2 + OFL, icon sprite additions, sign-card drawing rules, seal unchanged, install/battery/permission pictures re-themed by tokens (no redraw).

## 9. Needs Director approval

- **Tokens:** the whole §1.1 palette (B) incl. new `c-ink-inv`, `c-walk`/`c-ride` pairs, `c-saffron-soft` pair values, `c-on-danger` dark; base 22 px; `--tc`; weights 400/600; `tap-hero` 80, `tap-call` 96; radii `r-xs` 6, `r-sign` 16, `r-xl` 40.
- **Font:** Lexend 400/600 (OFL), self-hosted.
- **Icons:** `mic-ring`, `compass`, `more`; sign-card drawings `pole`, `exit`, `platform`, `change`, `dest` (§3.2).
- **Components:** `.plate`, `.signcard`, `.stepcard` (full-height), `.voice`, `.answer`, `.tl`/`.way`, `.hb`, `.prow`, `.banner` one-sentence rule, heading disc.
- **Open questions (defaults in bold):**
  1. Home's help row becomes the 帮忙 pill in the bar (no "call family or show a driver" sub-line on Home). **Default: yes.**
  2. Single-trip overview (H4) removed; 就走这条 starts guidance at once. **Default: yes.**
  3. First run grows to 4 pages (size gets its own page). **Default: yes.**
  4. Heading arrow on walk steps when the compass is reliable. **Default: yes, hidden otherwise.**
  5. Voice search answer is read aloud ("是陈笃生医院吗？"). **Default: yes, when voice is on.**
  6. Viewer map collapsed by default on short phones. **Default: yes (open at ≥ 700 px tall and on desktop).**
  7. Recent trips leave Home; Recent destinations live in typed search. **Default: yes.**

## Change log

| Version | Date | Change |
|---|---|---|
| v2.0 | 2026-11-27 | **Redesign B "Calm and big"** (owner pick). New palette (rice paper, tea clay, sage/sky step tints; seal and saffron kept), Lexend 400/600 self-hosted + device CJK, base 22 px, big-text layout rules, targets 56/80/96. New components: place plate (from C), sign card (pole/exit/platform/change/dest), full-height step card, voice hero, answer card, route timeline, help buttons, one-sentence banner. Frames rewritten for every 1.x screen and state: F1 (4 pages, live size page), H1 (voice-first, rows, long-press place menu), H2 (voice one-at-a-time + typed 3-row list), H3 single route + H3a others + H3b options, H5 step kinds (walk/heading/wait/arriving/ride/transfer/exit/last walk), H6/H6b kept, H11 copy without the map, H12 home variant, M map view, H9 3 + more, H10w where am I, H10 fitted driver card, P1 reordered, V progress list, Settings home + 9 subpages, What's new 2.0, X1. 1.x guide archived verbatim (`creative/archive/STYLE-GUIDE-v1.7.md`). |
| v1.7 | 2026-11-20 | 6i 1.2 fixes (archive). |
| v1.6 | 2026-11-20 | 6h M6 Android app (archive). |
| v1.5 | 2026-11-19 | 6g 1.1 smart search, voice, map credit (archive). |
| v1.4.1 | 2026-11-18 | 6f.11 text size 85 % (archive). |
| v1.4 | 2026-11-18 | 6f M5 launch frames (archive). |
| v1.3 | 2026-11-17 | 6d M3, 6e M4 (archive). |
| v1.2 | 2026-11-17 | 6c M2 guided trip (archive). |
| v1.0–1.1 | 2026-11-17 | First run, tokens, H1–H13, M1 states (archive). |
