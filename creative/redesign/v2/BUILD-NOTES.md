# 2.0 "Calm and big": build notes for Developers

Short and practical. The spec is `creative/STYLE-GUIDE.md` v2.0; the look is `creative/redesign/v2/prototype/index.html` (open it in a desktop browser for the screen picker, or `?s=<screen>&theme=dark&ts=2&noui=1`). When the two disagree, the style guide wins.

## 1. Tokens: file mapping

| 2.0 source | Build file | What to do |
|---|---|---|
| STYLE-GUIDE §1.1 colour table | `src/web/src/styles/tokens.css` `:root` and the dark block | Replace the values. Keep the `c-*` names. Add `--c-walk`, `--c-on-walk`, `--c-ride`, `--c-on-ride`, `--c-on-saffron-soft`, `--c-pocket`. Delete `--c-primary-text` (use `--c-primary`) and the `--tint-*` / `--ink-*` pairs (place discs use the soft pairs, §1.1). Copy from the prototype `:root`, which is the checked source. |
| §1.2 type | `tokens.css` (`--font`, `html{font-size}`), `styles/fonts.css`, `index.html` preloads | `--font` starts with `"Lexend"`. Base `calc(22px * var(--ts))`. Add `--tc: min(var(--ts),1.4)`. Remove every `font-weight:700/800/900` (use 600). `tabular-nums` on body. |
| §1.3 space / radii / targets | `tokens.css` | Add `--r-xs:6px`, `--r-sign:16px`, `--r-xl:40px` (was 36), `--tap-hero:80px` (was 72), `--tap-call:96px`. Remove `--e-2/--e-3` uses (sheets use the scrim). |
| §1.3 big-text rules | `app.css` `:root[data-text-size="xlarge"], :root[data-text-size="xxlarge"]` | One block of overrides, as the prototype's `.big` block. Classes: `x-big` (hide at big-text), `only-big` / `not-big` (short/long forms), `sr-big` (visually hidden at big-text). i18n: short forms are keys with the `_s` suffix. |
| §2 motion | `tokens.css` (unchanged tokens) + `app.css` | Screen transition = fade + 8 px rise. Remove the sideways slide. |
| §2.2 haptics | `platform` vibrate map | Unchanged six names. Only new call sites. |

`tokens.css` header comment should point to `creative/redesign/v2/prototype/index.html`.

## 2. Components: names and what they replace

| 2.0 component (class / TSX) | Replaces (1.x) | Where |
|---|---|---|
| `<Plate>` `.pl` (+ `.code`) variants `row`, `answer`, `title`, `sun` | plain name + address lines in search rows, tiles, H3 title, H12 name, B1 rows; `formatPlace` helpers | `ui/kit.tsx` |
| `<SignCard kind="pole|exit|platform|change|dest">` `.signcard` | `.sign` chip text in the step card, `.exittag` in steps, T7 sign chips | new `views/signCard.tsx` |
| `<StepCard kind>` full-height `.stepcard` | 1.x bottom-sheet `.stepcard` over the map in `Guide.tsx` | `views/Guide.tsx` (+ `guideModel.ts` adds `stepKind()` → walk / wait-bus / wait-train / ride-bus / ride-train / transfer / exit / last-walk) |
| `<MapView>` (route `?map=1` or a sheet-like full screen) | the always-on `GuideMap` in H5 and the H4 map card | `views/Guide.tsx`, `map/*` (map code unchanged; it just mounts on demand) |
| `<VoiceHero>` `.voice` | H1 search button with mic disc | `views/Home.tsx` |
| `<AnswerCard>` `.answer` + H2 voice state machine (one-at-a-time index, count, last, end) | H2 results list after voice | `views/Search.tsx` (engine: Dev "one-at-a-time" state machine) |
| `.prow` list rows | `.ritem` result rows | `views/Search.tsx` |
| `<RouteCard>` `.way` + `<Timeline>` `.tl` | `.card` route cards + `Chips` leg chain | `views/Routes.tsx` (`Chips` removed) |
| `<OtherWays>` H3a screen | cards 2–3 of the 1.x list | new route `/routes/other` (history entry) |
| `.hb` help buttons + `<MoreHelp>` | 5-row `HelpSheet` | `views/helpSheet.tsx` |
| `<WhereAmI>` H10w screen | `here` tab of `DriverSheet` | new route `/where` (or a screen inside Help) |
| `<DriverCard>` fitted card + switch row | `DriverSheet` tabs | `views/tripSheets.tsx` |
| `.banner` (one sentence) | `.banner`, `.banner.warn`, `.updbar` text length | `views/transit.tsx`, `views/launch.tsx` |
| `.row` 80 px rows | `.tile` grid on H1, Settings rows | `views/Home.tsx`, `views/Settings.tsx` |
| `<PlaceMenu>` (long-press sheet) | — (new, QA-78) | `views/Home.tsx` + reuse `PlaceRenameSheet`, `PlaceRemoveSheet` |
| Settings home + subpages (`/settings/me`, `/settings/size`, …) | one long `SettingsScreen` | `views/Settings.tsx` split per subpage (routes in `router/routes.ts`) |
| `<SizePicker>` (大一点 / 小一点 + list) | 5-card `.radiogrid` and `.seg.sizes` | `views/Welcome.tsx`, `views/Settings.tsx` |
| Viewer progress list `.stops` | step pill in the status block | `views/Viewer.tsx` |
| `.tripnote`, `.state`, toast, `.arrchip`, `.loadtag`, line tag, `.sharepill`, `.field2`, `.seg` | same | restyle only |

## 3. Removed in 2.0

- Atkinson Hyperlegible (files, `fonts.css` faces, preloads) and all 700/900 weights.
- H1: the date line, "今天想去哪里？", the location pill (From moves to H3), the `AA` button and its cycle, the `EN/中` toggle, the help row card (now the 帮忙 pill), the 带我回家 dock (now the 回家 row), recent trips on Home (Recent destinations live in typed search).
- H3: the 3-card list, the persimmon question title, `Chips` (bare-number leg chain), "选这条路 ›" link.
- H4 single-trip overview screen (就走这条 starts the trip; overview map behind 看地图). H4 stays only for multi-stop journeys (H4j).
- H5: the map behind the step card, the round "S-route" and broadcast map buttons, End top-left.
- Help: sub-lines on the buttons, five equal rows.
- Driver: three stacked tab buttons.
- Settings: the single long page; 减少动画 开/关 wording; the persimmon Get-the-app card at the top.
- `c-primary-text`, `tint-*`, `e-2`, `e-3`.
- Nothing is removed from behaviour, data or copy that the archive lists as unchanged (parity table, STYLE-GUIDE §5).

## 4. Data the UI now needs (engine / Worker asks)

1. **Place plate:** zh name (alias / zh-place DB), English name as printed, planning area, postal code; stop code for stops; station codes for stations. Missing → that part is omitted, never translated.
2. **Sign card:** stop name + code + the services at that stop (LTA BusStops/BusRoutes), the user's service; exit code + exit sign text (curated table); towards/terminus (engine; CCL next interchange).
3. **Single route pick** honouring the S-route preference, plus a `why` code (`least_walk | fewest_changes | fastest | only`).
4. **Voice search:** ranked list consumed one at a time; `count` remaining.
5. **Heading:** compass reliability flag (already computed for `mapHeading`) to show/hide the heading disc.
6. **Viewer:** the structured `step` on PUT (archive §6e.9 ask) for the progress list.

## 5. Assets

| Asset | Source | Notes |
|---|---|---|
| Lexend 400, 600 (Latin subset woff2) + OFL | npm `@fontsource/lexend` → `src/web/src/fonts/lexend-latin-{400,600}-normal.woff2`, `OFL-Lexend.txt` | Preload 600. The prototype uses a local Latin variable file (`prototype/fonts/lexend-latin-var.woff2`, OFL) for exploration only. |
| Icons | `IconSprite` in `ui/kit.tsx` | Stroke 2 px (was 2.2). New: `mic-ring` (mic at 2.5 px), `compass` (arrow in a disc), `more` (⋯), plus `person`, `text`, `globe`, `edit`, `up`, `down`, `trash`, `eye`, `redo`, `lock`, `route` as drawn in the prototype sprite (most already exist under 1.x names; reuse them). |
| Sign-card drawings | CSS + inline SVG, no image files | Fixed colours `#23201B` / `#F6F2EA` / `#FFD23F`, `r-sign` 16, 10 px pole at 55 %. See prototype classes `.sign`, `.pole`, `.plate`, `.svc .me`, `.chg`, `.tw u`. Never logos or operator liveries. |
| Seal | `creative/logo/final/*` | Unchanged. |
| Install / battery / permission pictures | `creative/m5/install/*.svg`, `creative/m6/pictures/*.svg` | Unchanged files; they read `--c-*` tokens, so they pick up the 2.0 palette when inlined. Check them in dark mode once. |
| Launcher, splash, notification icon | `creative/m6/android-res/` | Unchanged (no APK in 2.0). |

## 6. Checks to keep green

- `node creative/redesign/v2/tools/render.js audit v2`: 360/390 × 100/200 % × light/dark for every prototype screen + the 1280 viewer; flags horizontal scroll, clipped text, targets under 56 px, overlapping targets and any text node under 7 : 1 against its real background. Result at handover: **0 issues / 148 configs**.
- `node creative/redesign/v2/tools/render.js fold v2`: the first hero ends above the fold at 200 % on 360×740 and 390×844. Result: **none below the fold**.
- `node creative/redesign/v2/tools/render.js shots v2` → `creative/redesign/v2/shots/` (390×844 zh 200 % light/dark; a few 100 % refs; viewer desktop).
- QA should port the same three checks to the built app (the 1.x QA scripts already do scrollWidth and 56 px; add the contrast walk and the fold check).
