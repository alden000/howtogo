# B · Calm and big: "one thing, said once, very large"

**Idea.** Design for the core user first: Chinese at 200 %, arm's length, maybe in sunlight, maybe nervous. Each screen asks **one question** or gives **one instruction**, and has **one huge action**.
- She talks instead of typing. Home is mostly a microphone.
- She confirms one place at a time ("是这里吗？").
- She sees one way to go ("最好走的路").
- Guidance is a full-height card that shows **what she will see**: a drawn sign card of the bus-stop pole with its name, code and her bus number lit in saffron.

The map is still there, behind "看地图". It is never the main way she finds her way. Colours are softer: rice paper, tea-clay and sage, with a pale tint for each kind of step (walk = sage, ride = sky). Saffron is kept for the one moment that must shout.

**Who it serves best.** The audit's core user and the NN/g senior profile:
- She is hesitant to explore, gives up twice as often and keeps a written step list.
- She reads a directive ("走到巴士站") better than a map (Montclair study) and matches first-person cues (Paris field study).

B also gives the family viewer a plain sentence plus a stop list instead of a dashboard.

## How it answers the audit's High findings
| # | Finding | Fix in B |
|---|---|---|
| 1 | Last walk step breaks | Step cards are full height with a single text column, and there is no icon column left to collide with. |
| 2 | Meta before instruction | The order is step number (small) → **instruction** → distance → sign card → **再说一遍** (hero) → 上一步/下一步. Times live in Help/全程. |
| 3 | No route above the fold | Only **one** route is shown, as a vertical timeline, with an 80 px **就走这条**. "看看别的路" is a quiet second action. |
| 4 | English-only search | One answer per screen: the zh name in large type, the English sign name, "在 Novena，邮区 308433". Then **对，去这里** / **不是，看下一个**. |
| 5 | Map sliver | The sign card replaces the map. The map is one tap away and full-screen when opened. |
| 6 | Driver card | A full-bleed white card that fits itself to the screen, ignores app text size, puts the postal code on saffron and uses a 64 px close. |

Medium findings:
- **Home (#7):** the greeting, the voice button, 打字, 回家 and 常去的地方. Nothing else.
- **Chips (#8):** a timeline with words.
- **Banners (#9):** at most one sentence, inside the card.
- **End vs Back (#10):** 帮忙 left, 结束 right and quiet.
- **Help:** three big buttons (打给女儿 in jade, 96 px). "更多帮忙" holds the rest. 995 is last and outlined.

## Risks
- **One result at a time** slows things down when the first guess is wrong. Mitigations: show the count ("还有 2 个差不多的地方"), and swap to a 3-row list when she types rather than speaks. User testing should decide.
- **Hiding alternatives** can hide a better route for her (for example, she prefers MRT). "看看别的路" must be obvious, and the Settings preference "少走路 / 少换车" should shape the single pick.
- **Sign cards depend on data.** The bus stop code, name and services come from LTA data. MRT exits and lines come from data we have. Landmark cues ("看到 7-Eleven 左转") need new data, so B launches with stops and stations only.
- **A new palette and face.** Lexend (OFL) is a new Latin face. Medium-weight CJK (500/600) depends on the device: older Android may only have 400/700, so 600 falls back to 700. That is fine.
- **Voice-first needs STT.** Web Speech is uneven across Android browsers, and the Capacitor app would use native STT. Typing stays one tap away.

## Effort
| Work | Hours |
|---|---|
| New tokens, palette and type (Lexend self-host), big-text rules | 10 |
| Home (voice hero, STT states, rows) | 10 |
| Search one-at-a-time flow, list fallback, "did you mean" | 12 |
| Single-route screen and timeline; alternatives screen | 10 |
| Sign card component (bus pole, MRT exit, station), from existing stop/exit data | 16 |
| Full-height step cards for walk/wait/ride/transfer, map as a view | 16 |
| Get-off and arrival restyle (structure kept) | 4 |
| Help (3 + more), driver card, viewer stop list | 10 |
| Voice-line copy pass and TTS timing | 4 |
| Baselines, e2e flow updates, QA at 360/390 × 100/200 %, senior user test (2 sessions) | 20 |
| **Total** | **≈ 112 h** |

## Files
- `prototype/index.html`: 8 screens, clickable, self-contained. Flags: `?s=…&theme=dark&ts=2`.
- `shots/`: 390×844 at zh 200 %, light and dark.
- `TOKENS.md`: tokens and contrast ratios.
