# 怎么去? — Creative direction

**Version:** v2.0 (2026-11-27) · **Owner:** Creative · **Status:** direction B "Calm and big" picked by the owner for release 2.0 (Director log 2026-11-27); the 2.0 frames await Director approval of the items in STYLE-GUIDE §9. v1.0–v1.5 history is in the change log and decisions D1–D34 below.
Companion files: `creative/STYLE-GUIDE.md` v2.0 (tokens, components, every frame), `creative/redesign/v2/prototype/index.html` (clickable 2.0 prototype), `creative/redesign/v2/BUILD-NOTES.md` (for Developers), `creative/redesign/audit/AUDIT.md` (the 1.2.2 audit that 2.0 answers), `creative/redesign/concepts/` (concepts A, B, C), `creative/archive/STYLE-GUIDE-v1.7.md` (1.x guide, verbatim), `creative/logo/`, `creative/m5/`, `creative/m6/`.

---

## 1. Brand idea

> **Every question has a way. 每个“怎么去？”都有答案。**

The app's name is a question older people ask every day: *怎么去?* "How do I get there?" The brand answers it the way a patient grandchild would: by walking beside them, one step at a time, never rushing and never making them feel slow. The 去 seal's last stroke rises to a saffron dot: **the question resolves into a place.** That dot is the destination on every map, the "get off now" colour and the dot that lands when she arrives.

### 2.0: "Calm and big" — one thing, said once, very large

1.x was correct and AAA, but at 200 % it was the 100 % layout zoomed: the thing she had to do next was often below the fold, under meta, a map strip or a banner (audit #2, #3, #5). 2.0 designs for the core user first: **Chinese at 200 %, at arm's length, maybe in sunlight, maybe nervous.**

- **Each screen asks one question or gives one instruction, and has one huge action.** Home is mostly a microphone. Search confirms one place at a time ("是这里吗？"). Routes shows one way ("就走这条"). Guidance is one full-height card.
- **Show what she will see.** A step card draws the sign she is looking for: the bus-stop pole with its name, code and *her* bus number lit in saffron; the MRT exit letter in its box; the platform sign with "往 HarbourFront 方向". Research favours directive, first-person cues over maps for older wayfinders. The map is one tap away ("看地图"), never the main way.
- **Write places the way Singapore writes them.** Every place is a bilingual **plate**: the Chinese name she says, the English she will read on the sign, and the codes a driver or a pole uses (postal, stop, station). Chinese speaks; English points.
- **Big text is a layout, not a zoom.** At 150–200 % secondary lines go, instructions use their short form, chrome is capped, and the one action stays above the fold.
- **Softer, calmer colour.** Rice paper, tea clay and sage/sky tints for the kind of step (walk = sage, ride = sky). Saffron is kept for the one moment that must shout. The seal stays exactly as it is.

### Personality: the kind companion (陪你去的人)
| We are | We are not |
|---|---|
| Calm, unhurried, warm | Cute, childish, or patronising ("Great job, sweetie!") |
| Plain and concrete ("Bus 139 comes in 4 min") | Technical ("ETA recalculating…", "GPS signal lost") |
| Respectful: we talk to an adult who has lived a full life | Alarmist (red flashing, "WARNING") |
| Honest about limits ("Bus times can change by a few minutes") | Over-promising |
| Quietly proud of the user when they arrive | Gamified (no points, streaks or badges) |

Visual personality, 2.0: **rice paper, tea clay, sage and sky, with the persimmon seal and saffron.** Warm and kopitiam-familiar, clear of Google Maps colours and of the SMRT / SBS Transit / LTA / OneMap identities. Lexend (designed for reading ease) carries Latin and numbers; the phone's own Chinese font carries Chinese. No 900 weights anywhere: calm comes from size and space, not from shouting type.

## 2. Design principles for seniors

1. **One thing at a time.** One question or one instruction per screen, one hero action (80 px). Secondary actions are quieter and never compete.
2. **Big text is its own layout.** At 150–200 % the one action is above the fold on a 360×740 phone; secondary lines drop; instructions have short forms; nothing truncates, nothing scrolls sideways.
3. **Show what she will see.** Steps draw the sign (pole, exit, platform, interchange, destination) from real data. Never guessed, never a photo, never a logo.
4. **Words, not bare numbers.** "走 4 分钟 → 坐 [139] 号巴士，6 站", never "4 › 139 › 1".
5. **Every place is a plate.** zh name + sign English + codes, in every list, title and card.
6. **Big, close, high-contrast.** Base text 22 px; every text pair AAA (≥ 7 : 1) in both themes; targets 56 px, hero 80 px, call 96 px.
7. **No gestures required.** Every long-press, swipe or pinch has a visible button that does the same.
8. **Say it, show it, buzz it.** Key moments go out as big text, voice and vibration; any one is enough.
9. **Forgiving everywhere.** Wrong turns are "another way". Back never silently ends a trip. Destructive steps ask once, kindly, with "keep" as the primary.
10. **Family is part of the product.** 帮忙 is one tap away on every screen; calling a daughter is the first, biggest help button.
11. **Earn the celebration.** Arrival is warm and brief, and different when she gets home.
12. **Respect the device.** Old phones, low battery, bright sun: high contrast, no thin type, no blur, a truly dark dark mode, self-hosted fonts only.

## 3. Voice rules

- **Calm.** Short sentences. No exclamation marks, except 到了！ and "the bus is here".
- **Warm.** Talk like a kind relative. Use 你, never 您.
- **Plain.** Concrete numbers and nouns: minutes, stops, the bus number, the sign. No jargon.
- **One action per moment,** verb first: 走到… / 在这里等… / 下一站下车.
- **Ask one question.** Confirmations are a question she can answer with one tap: 是这里吗？ · 对，去这里 / 不是，看下一个.
- **Never blame.** "你走了另一条路", not "走错了". "没听清楚", never "你说得不清楚".
- **Never point at the map.** Say where to go ("先走到 Blk 84 巴士站"), not "follow the dot".
- **Honest about limits.** Estimated is 约; live is 实时; we never claim what we can't know ("{fam} 的页面会显示你到了", not "她知道你到了").
- **Safety is clear, never alarmist.** 995 is offered plainly and sits last.
- **Chinese first, English equal.** Every string exists in both, written to fit together. Sign text stays in English as printed.
- **Voice lines** are the on-screen headline (long form), spoken once at rate 0.9, never longer than one breath. Voice search reads back the answer: "是陈笃生医院吗？".
- **Banned:** 错误 / error, 失败 / failed, 无效 / invalid, 警告 / warning, recalculating, GPS, ETA, transit, route (use 路 / way), 请稍候 (use 我在帮你…), "Oops"; and in the app UI: AI, 智能, 人工智能, 机器人, Claude.

### Copy examples (2.0)
| Moment | 中文 | English |
|---|---|---|
| Greeting | 早上好，林阿姨 | Good morning, Auntie Lin |
| Voice hero | 按这里，说你要去哪里 | Tap here and say where you want to go |
| One at a time | 是这里吗？ · 对，去这里 / 不是，看下一个 · 还有 2 个差不多的地方 | Is it this place? · Yes, go here / No, show the next one · 2 more places like this |
| One way | 去 陈笃生医院 · 25 分钟 · 大约 11:56 到 · 走路最少的路 · 就走这条 / 看看别的路 | To Tan Tock Seng Hospital · 25 min · arrive about 11:56 · the least walking · Go this way / See other ways |
| Walk step | 走到这个巴士站 · 还有 120 米 · 你会看到这个牌子： | Walk to this bus stop · 120 m to go · Look for this sign: |
| On board | 坐着就好 · 还有 4 站 · 下一站：Opp Shaw Plaza | Sit back · 4 stops to go · Next stop: Opp Shaw Plaza |
| Get off now | 到站了，请下车 · 车停稳了再站起来，慢慢下车。 | This is your stop. Get off now · Wait until the bus stops, then get off slowly. |
| Off route | 没关系，你走了另一条路。我在帮你找新的路… → 找到了新的路。先走到 Blk 84 巴士站。 | That's okay, you took another way. I'm finding a new way for you… → Found a new way. First, walk to the Blk 84 bus stop. |
| Help | 别担心，我来帮你 · 打给美玲 · 给司机看地址 · 我在哪里 | Don't worry, I'm here to help · Call Mei Ling · Show the driver · Where am I |
| Arrival home | 到家了 · 你做得很好 · 告诉美玲我到家了 | You're home · Well done · Tell Mei Ling I'm home |
| Clear recents | 要清除最近去过的地方吗？常去的地方不会删除。 | Clear your recent places? Your saved places stay. |

## 4. Decisions

D1–D34 are the 1.x decisions, kept for the record. 2.0 **supersedes** D2 (palette → D36), D4 (base 20 px → 22 px, D37), D5 (type → D37), D9 (follow-me map as the default view → D39), D10 (Help order → D42), D11 (driver tabs → D43) and D16 (route cards → D40). D1's mark was already replaced by the seal (D17). All other decisions stand.

| # | Decision | Why |
|---|---|---|
| D1 | Brand idea **"Every question has a way"**, mark = **Question Path** (concept A). | It turns the app name into the mark. It is ownable, reads at 16px, and avoids pins, arrows and transit logos. |
| D2 | Palette: **persimmon `#9A3412`** primary, **saffron `#FFD23F`** for destination and attention, **jade `#0E5B49`** for family and "safe", on **warm paper `#FBF5EC`**. Dark mode uses warm charcoal `#14110E` with persimmon lifted to `#FF9466`. | Warm and culturally familiar. AAA with white text. Distinct from Google, SMRT, SBS, LTA and OneMap. |
| D3 | **Attention is saffron, not red.** "Get off at the next stop" is a full saffron panel with a ringing bell, an edge glow, a long vibration and voice. Red is reserved for 995 only. | Red alarms older users. Saffron has the highest luminance contrast with ink (12.1:1) and is still visible in sunlight. |
| D4 | **Base text 20px, in-app text size 100/125/150/200%**, on top of the OS setting. Layout reflows (tiles go to one column, chips wrap). Nothing truncates except the decorative URL in the family preview. | Low vision is the norm, not the edge case. |
| D5 | Type: **Atkinson Hyperlegible** (Latin and numerals, designed for low vision) + **Noto Sans SC** (CJK), weights 400/700/900 only. | Clear 0/O, 1/l/I and bus numbers. Strong CJK at large sizes. |
| D6 | **Signage-first naming:** stops and stations appear exactly as on the pole or sign (English), with the Chinese name beside them. | Users match what they read on the street. SG signage is English-first. |
| D7 | MRT lines are shown as a **line tag** (colour stripe + code text "NS", ink on surface), never colour alone. | Colour-blind users. Some official line colours fail 3:1 on our surfaces (CC orange on paper is 1.9:1), so the text carries the meaning. |
| D8 | **Back never silently ends a trip.** Back from live guidance opens "End this trip?" with **Keep going** as the primary action. Every screen, sheet and dialog is a history entry (§7). | Accidental Back is common with shaky hands. |
| D9 | **Follow-me is the default** in guidance: heading-up, the user dot sits in the upper third above the step card, and the camera eases. One button toggles to "See whole trip" (north-up, fitted). No pan or pinch is needed. | It matches how people hold the phone while walking. |
| D10 | **帮忙 Help** is a persistent, high-contrast ink pill in guidance and a row on Home. Its order is: call family → show the driver my address → where am I → find my way again → 995 (last, outlined). | The most common real need is "call my daughter". Next is "tell the taxi uncle where I live". |
| D11 | **Show the driver** is a full-screen, always-light card: big English address and postal code (on a saffron highlight), Chinese underneath. It has three tabs: where I'm going, my home, where I am. | Taxi and private-hire drivers read English. Postal codes are what they type. |
| D12 | **Share my trip** is time-boxed to *this trip* and stops on arrival. Family see a no-install web page with the ETA, plain status ("On bus 139, 3 stops to go"), a map and **Call Mum**. | Privacy by default. It builds trust for both the senior and the family. |
| D13 | **Arrival moment (v1.1):** the 去 seal stamps down, the last stroke (the path) draws, the saffron dot lands on its end and ripples out, petals rise, the voice says "到了！你做得很好", and an arrival vibration plays. About 2.5 s. With reduce motion, the finished seal shows at once. | A signature, brand-owned moment: the mark itself "arrives". A seal is also the gesture of completion, so it marks the user's achievement. |
| D14 | **Say it again** is always on the step card. The voice toggle is in the top bar, and the speaker icon shows its state. | Users miss lines on noisy buses. Repeating is the most-used control in senior voice UX. |
| D15 | Prototype map is an **illustrated Toa Payoh–Novena map** (not to scale). The build uses **OneMap tiles** (Default by day, Night in dark mode) with the same overlays and the required OneMap/SLA attribution. | It shows the art direction for route overlays independent of tile style. Attribution is planned from day one. |
| D16 | Route options show at most **3 cards**, labelled by what seniors care about: 最少走路 Least walking (recommended, persimmon border), 最快 Fastest, 最少转车 Fewest changes. ~~Each card also shows "No stairs" or "Lifts all the way".~~ v1.1: those facts are hidden until a data source exists (owner, D-8; research in M3). | Walking distance and stairs matter more than 4 minutes saved. |
| D17 | **Logo: B, the 去 seal** (owner's pick over the recommended A). Refined into a white-on-persimmon chop: 土 over 厶, whose last arm is a path rising to the saffron dot (the 点 of 去 = "arrived"). Pixel-grid favicon geometry so it reads at 16px; maskable, mono and wordmark variants. Spec in STYLE-GUIDE §0. | The owner prefers the Chinese character. Making the dot the destination keeps A's best idea, and a solid seal (not an outline frame) fixes B's 16px weakness. |
| D18 | **M1 states** (STYLE-GUIDE 6b): one calm state panel for every empty, error and offline case, never red; first run of at most 3 skippable pages; a location explainer before the browser prompt; the "Start" button exists only behind flag `guide` (OQ5), with no preview badge. | Seniors read errors as "I did something wrong". One familiar layout plus "try again" keeps them calm. |
| D19 | **Two-stage get-off (M2):** "下一站下车" stays the saffron panel (get ready); "到站了，请下车" (H6b) is a full **ink** takeover with saffron type and a saffron edge glow (go now), plus a doubled `getoff` vibration. One repeat after 20 s if not acknowledged, never more. | The change of colour tells the user that the moment has moved on, even without sound. Saffron on ink is still 12.1:1, and the glow stays visible around an ink sheet, which it would not around a saffron one. |
| D20 | **Nothing covers the map (M2):** the guidance top bar is a solid band, the map lives only between the band and the step card, and the puck sits 66% down that window. Banners and notes go in the band or the card, never on the map. Pocket view is a black, map-free screen with one glyph, one line and "打开". | The D-8 review found a station label under the End button. A layout rule fixes the whole class of bug, at every text size, instead of nudging one label. |
| D21 | **One haptic vocabulary:** `tick, confirm, attention, getoff, arrive, gentle` (STYLE-GUIDE 6c.13) everywhere, the web shell included. | Two sets of names had already drifted apart. Feel is part of the brand: one strongest pattern, used only for getting off. |
| D22 | **Honest live data (M3):** every live number says where it comes from (实时 Live only for a monitored bus, otherwise 约 About / By timetable); missing exits, fares and station names are hidden, never guessed or machine-translated. Seat load, wheelchair and deck are words + glyphs, never colour. | Trust is the product. One wrong "Live" or invented exit costs more than a blank line. |
| D23 | **Disruption is saffron, not red (M3):** the MRT disruption banner uses the saffron rule, the line tag and a plain sentence ("有些站暂时没有地铁"), with one action: 找别的路 Find another way. LTA's own text is one tap away, in English, as published. | Saffron already means "pay attention, act" (get off). Red stays 995-only. |
| D24 | **Station names as on the sign (M3):** zh name + line-code tag + English sign text in zh UI; voice says the zh name only. Circle Line direction is "往 {next interchange} 方向", never clockwise/anticlockwise. | Seniors match the screen against the platform sign, which shows English, Chinese and a code. |
| D25 | **Honest sharing (M4):** we say the link is ready/sent, never "she can see you now" or "she knows you arrived" (we can't know). The family viewer is a calm, standalone page; "help" is a saffron panel with a call button, not an alarm; link previews carry no name or place. | Families must be able to rely on every sentence. Calm copy prevents both panic and complacency. |
| D26 | **Family can help, the senior decides (M4):** caregiver setup is a one-time, end-to-end encrypted hand-off (QR on the senior's phone, key in the link fragment) that changes nothing until the senior taps one big "好，用这些". Contacts stay on the phone. | Seniors rarely set up apps themselves, but it is their phone. Security copy is one plain sentence next to the action. |
| D27 | **Privacy in plain facts (M5):** `/privacy` says what stays on the phone, what reaches our server and for how long, and who else is involved, using only facts the code makes true (TTLs, telemetry fields, Delete all). No legal claims, no contact line until the owner gives one. | Trust comes from sentences a daughter can check. A promise the code doesn't keep (e.g. "delete all" leaving cached searches) is worse than no promise, so the page lists the build facts it depends on. |
| D28 | **Launch helpers never interrupt a trip (M5):** the update bar, What's new, install card and in-app-browser bar appear only on Home or Settings; battery saver shows as a quiet leaf chip, announced once, never by voice. | Guidance is the product. Anything else waits for a calm moment. |
| D29 | **Draw the iOS steps, don't screenshot them (M5):** three simple token-coloured pictures with a saffron "tap here" ring, inlined so they follow dark mode; text carries the meaning. | Screenshots age with every iOS release and break in dark mode; saffron already means "this one, now". |
| D30 | **Field test without names (M5):** one sheet, 3-face scales, the owner writes for the senior; consent read aloud says "if it's hard, that's the app's fault". | Seniors blame themselves. The form and the consent line make it safe to say "this was hard". |
| D31 | **The seal on the phone (M6):** the launcher icon is the solid persimmon seal with the 去 glyph and saffron dot, sized for every OEM mask; themed icons get the glyph alone; the notification icon is the glyph without the seal, on the favicon pixel grid; the splash is the seal on warm paper (charcoal at night) with no wordmark or animation. | One mark everywhere she taps. A seal outline or a filled square turns to a blob at 24 dp; the glyph alone still reads 去. A longer splash would only delay H1. |
| D32 | **Show the next system screen, don't describe it (M6):** every permission, battery and install step comes with a simple drawn picture of the screen she will see, a saffron ring on the one thing to tap, and one honest line that the words on her phone may differ. Brand-specific battery steps for 6 makers + a generic one; status ✔ only claims what Android tells us. | Android's dialogs and OEM menus are where seniors stall. A picture of the exact next screen is the shortest path; honesty about menu names and the Autostart blind spot keeps trust when the phone differs. |
| D33 | **The lock screen is public (M6):** notifications show the step and the stop sign, never the destination, home address or a family name; the instruction lives in the first 6 zh / 12 en characters of the title so it survives truncation at large font sizes; the strongest vibration stays on get-off alerts only (off-route goes on the quieter channel). | Anyone can read a locked phone on a bus. The stop name is what she needs to see; where she is going is nobody else's business. |
| D34 | **Sideloading explained calmly (M6):** the `/android` page has one Download button, the SHA-256 for family who want to check, drawn install steps, a jade "why Play Protect asks" note (normal, not dangerous) and a saffron "don't uninstall to update" note; no store links, no "safe/verified" claims. | Seniors (and their children) are rightly wary of "unknown apps". Plain reasons and checkable facts beat reassurance; losing her places by uninstalling is the one real risk, so it gets the attention colour. |
| D35 | **Direction B "Calm and big" for 2.0** (owner pick 2026-11-27): one question or instruction per screen, one hero action, big text as its own layout; voice search one place at a time, typed search a 3-row list; C's bilingual place plate for every place name; the seal and saffron stay. | The audit found the 1.x 200 % experience was the 100 % layout zoomed, with the next action below the fold on every key screen. B serves the core user (zh, 200 %, nervous) first; the plate fixes English-only results (QA-80). |
| D36 | **Palette B:** rice paper `#F6F2EA`, tea clay `#7C3A26` primary (dark `#F0A585`), jade `#2E5E52` for family, sage/sky step tints, saffron unchanged; every text pair AAA, computed and audited on rendered text. The seal keeps its own persimmon `#9A3412`. | Softer surfaces calm the screen; step tints tell walk from ride without reading; saffron keeps its one job. Separating the seal colour from the UI primary keeps the mark stable. |
| D37 | **Type:** Lexend 400/600 (OFL, self-hosted) for Latin and numerals with tabular figures; the device CJK font at 400/600; base 22 px; no 700/900. Typesetting rules: names never break, numbers never leave their units, thin space at script joins. | Lexend was designed for reading ease and has clear numerals; one weight step keeps the calm; the audit found broken names and orphaned units. |
| D38 | **Every place is a plate** (zh name · sign English · code boxes), never machine-translated, codes only from data. | She says the Chinese, reads the English on the sign, and the driver types the postal code: one object serves all three. |
| D39 | **Sign card, not map:** guidance is a full-height step card that draws the sign she will see (pole with her bus lit, exit box, platform, interchange, destination); the map is a full-screen view on demand. A heading arrow shows only when the compass is reliable. | Directive, first-person cues beat maps for older wayfinders; the 1.x map strip at 200 % was a 170 px sliver. |
| D40 | **One route, with words:** H3 shows the single best way for her preference with a word timeline and "就走这条"; up to 3 others are one quiet tap away (看看别的路). The single-trip overview screen is removed. | One decision per screen; alternatives stay obvious, and her preference shapes the pick. |
| D41 | **Voice-first Home:** greeting, voice hero, typed search, 回家, my places; help as the ink pill; long-press a place to edit or remove it, with the same actions in Settings. | Home is one question. Long-press is a shortcut, never the only path. |
| D42 | **Help = three big buttons:** call family (jade, 96 px), show the driver, where am I; "更多帮忙" holds the rest; 995 last and outlined. | The 1.x sheet was three screens long at 200 %; the three most common needs now fit one screen. |
| D43 | **The driver card fits itself:** always white, ignores app text size, steps type down until the whole card fits, postal code on saffron above the fold; "where am I" is its own screen. | The driver needs the whole address at a glance; at 200 % the 1.x card hid the postal code. |
| D44 | **Settings as a short list of big rows,** each opening one subpage; text size is a live "这样看得清楚吗？" page with 大一点 / 小一点; clear-recents says "常去的地方不会删除". | 1.x Settings was six screens at 200 %; seniors choose better from one visible question than from five radio rows. |
| D45 | **Banners are one sentence**, one at a time, in flow, never over content. | The 1.x disruption banner wrapped to 4-character columns and pushed the greeting off screen. |

## 5. Open questions
- Privacy contact line (PDPA contact point): still open (archive §6f.1); until then it points to Report a problem.
- 2.0 defaults for the Director (STYLE-GUIDE §9): Home help as the bar pill; single-trip overview removed; first run 4 pages; heading arrow; voice answer read aloud; viewer map collapsed on short phones; recent trips leave Home.
- Senior user test (2 sessions, owner offered on the preview mid-build): one-at-a-time vs list for voice; sign-card recognition at the stop.

## Change log
| Version | Date | Change |
|---|---|---|
| v2.0 | 2026-11-27 | Direction B "Calm and big" for release 2.0 (D35–D45): one thing per screen, big text as a layout, voice-first Home, one-at-a-time voice search + 3-row typed list, bilingual place plate, sign cards instead of the map, one route with words, three-button Help, fitted driver card, Settings as big rows, new palette (rice paper, tea clay, sage/sky) and Lexend; principles and voice rules rewritten; D2, D4, D5, D9, D10, D11, D16 superseded. |
| v1.5 | 2026-11-20 | M6 Android app frames (STYLE-GUIDE 6h, v1.6): launcher/themed/notification icons and splash as real files, native permission explainers and denied states, DND note, battery guide for 6 brands + generic with drawn steps, no-Chinese-voice sheet, WebView-too-old screen, notification copy and lock-screen rules, update notice, web Get-the-app card, `/android` download page (D31–D34). |
| v1.4 | 2026-11-18 | M5 launch frames (STYLE-GUIDE 6f, L1–L9): Privacy page, About rework, update bar + What's new, install helper with drawn iOS guide, in-app-browser bar, battery saver + leaf chip, offline cold start, Settings order + error counts, field-test form and consent line (D27–D30). |
| v1.3 | 2026-11-17 | M3/M4 frames (STYLE-GUIDE 6d, 6e): bus-arrival chip states (live, arriving, by timetable, no data, last bus gone, not running), load/wheelchair/deck tags, MRT disruption banner + find another way, exit hint, transfer card, Circle Line copy, station-name rule, fare + concession note, recent trips (D22–D24); share flow end-to-end, sharing pill states, family viewer page `/t/:id` with 15 states and a desktop layout, full Help with 995 confirm, family contacts, caregiver setup, taxi hand-off (D25–D26). Prototype v1.3 + `viewer.html`. |
| v1.2 | 2026-11-17 | M2 guided-trip frames (STYLE-GUIDE 6c): H6b get off now (D19), pocket view, multi-stop builder, H4 journey and waypoint arrival, resume and voice unlock, manual controls, re-route failed/offline, no-voice help, weak GPS and MRT estimate, canonical haptic map (D21); H5 layout rule (D20). Prototype v1.2 adds H6b, pocket view, manual mode and re-route failed. |
| v1.1 | 2026-11-17 | Owner sign-off applied: logo B master (D17), arrival moment rebuilt around the seal (D13), stairs/lift facts hidden (D16), M1 state frames (D18, STYLE-GUIDE 6b). |
| v1.0 | 2026-11-17 | First creative run: brand idea, principles, voice, D1–D16, logo concepts, tokens, motion and haptics, components, frames H1–H13, interactive prototype. |
