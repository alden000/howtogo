# 怎么去? Worker API (v1, M3/M4 additions)

Base: same origin as the PWA. D-10: ONE Worker (`howtogo`) serves the PWA from Workers Static Assets (`src/web/dist`, SPA fallback, headers from `src/web/public/_headers`) and runs Worker code only for `/api/*` (`run_worker_first`). The PWA calls relative `/api/...` (`VITE_API_BASE` empty).
All responses are JSON (`application/json; charset=utf-8`) unless noted.

## Common rules
- **Errors:** `{"error":{"code":"<machine_code>","message":"<plain sentence>"}}`. Messages are plain English; the PWA should map `code` to its own zh/en text.
- **Upstream failure** (OneMap/LTA down, timeout after 8 s, non-2xx, bad JSON, token renewal failed): `502 {"error":{"code":"upstream_unavailable",...}}`. Upstream bodies are never forwarded.
- **Not configured** (secret missing): `503 not_configured`.
- **CORS:** only origins in `ALLOWED_ORIGINS` get `Access-Control-Allow-Origin`. A request carrying any other `Origin` gets `403 origin_not_allowed`. Requests without `Origin` (same-origin GET, curl) are allowed.
- **Singapore bbox** (all coordinate inputs): lat 1.13–1.48, lng 103.59–104.10 → otherwise `400 out_of_bounds`.
- `X-Cache: HIT|MISS` tells whether the Worker cache answered.
- **Rate limits (M1 AC 20, M4 AC 47):** per IP, sliding window, kept in each isolate's memory (so the effective limit is per IP per isolate). Over the limit → `429 {"error":{"code":"rate_limited",...}}` with `Retry-After: <seconds>`. IPs are hashed with a random per-isolate salt, never logged, and forgotten when the window passes. Requests without `CF-Connecting-IP` (local dev) are not limited.

  | Endpoint | Limit |
  |---|---|
  | `/api/search`, `/api/route`, `/api/revgeocode`, `/api/bus-arrival`, `/api/alerts`, `/api/lifts`, `/api/stops` (shared bucket) | 60 / min |
  | `/api/search` Claude rewrites (1.1; cached answers are not counted) | 20 / hour (over → plain results, no error) |
  | `POST /api/share` | 10 / hour |
  | `GET /api/share/:id` (viewer polling) | 1 per 5 s per share |
  | `POST /api/setup` | 5 / hour |
  | `GET /api/setup/:code` (counted for unknown codes too) | 30 / hour |
  | `PUT`/`DELETE /api/share/:id`, `/live` WebSocket, `/api/health` | not IP-limited (owner writes have the per-share 3 s limit; `help` bypasses it, D-7) |
- Other codes: `400 invalid_*` / `missing_query`, `404 not_found`, `405 method_not_allowed`, `413 payload_too_large` (bodies > 4 KB; `POST /api/setup` allows the 4096-byte ciphertext in base64url, ≈ 5.5 KB), `500 internal_error`.

## GET /api/health
`{"ok":true,"fixtureMode":true|false,"onemap":"ok"|"missing"|"fixture","lta":"key"|"proxy"|"none","ai":"on"|"off","version":"x.y.z"}` (M5 AC 31: `onemap` = credentials set or not, never token expiry; `version` = the deployed web build), `Cache-Control: no-store`, not rate-limited. `lta`: `key` = own `LTA_ACCOUNT_KEY` secret (all LTA endpoints); `proxy` = no key but the `LTA_PROXY` service binding to `whereisthebus-lta-proxy` (bus arrival; `/api/alerts` and `/api/lifts` answer 503 `not_configured`). The stop index always comes from `LTA_PROXY`, whatever `lta` says; `none` = no LTA data. `ai` (1.1) is `on` when the `ANTHROPIC_API_KEY` secret is set, `AI_DAILY_CAP` > 0 and fixture mode is off (never the key or the day's count). `fixtureMode` is true when `FIXTURE_MODE=1`; the PWA then shows the "示范路线 / Sample routes" banner on Home, Search results and Route options.

**2.0 (AC 80), 2.0.1:** `/api/health` also carries `"stops": {"source":"proxy","age":3600,"asOf":"<ISO>","sourceLastUpdated":"<ISO>","count":5100,"building":false}`: `source` = `proxy` (the `LTA_PROXY` binding), `fixture` (fixture mode, the synthetic index) or `none` (no binding); `age` = seconds since this Worker built the index (`null` with `asOf`/`sourceLastUpdated` `null` and `count` 0 before the first build); `sourceLastUpdated` = the proxy's `lastUpdated` it was built from; `building` = a build is in progress. Reading health never starts a build. No key material.

**2.0.5:** `"voice":"on"|"fixture"`: `on` = the Workers AI binding is there and fixture mode is off (`POST /api/voice` runs Whisper); `fixture` = the canned answer (fixture mode, or no `AI` binding).

## POST /api/voice   (2.0.5, multilingual voice search)
Body: the recorded clip (`Content-Type: audio/*`, e.g. `audio/webm;codecs=opus` or `audio/mp4` from MediaRecorder; `audio/wav` works too), ≤ 512 KB (~15 s).
`200 {"said":"我要去 Toa Payoh 巴刹","heard":"Toa Payoh 巴刹","lang":"zh","queries":["Toa Payoh market","Toa Payoh"]}`, `Cache-Control: no-store`.
- **2.0.6 `heard`:** one short, clean line of what the person asked for, in their language, with mishearings fixed (Claude; e.g. "or else you don't borrow Market" → "Tiong Bahru Market", "我要去陈笃生医院" → "陈笃生医院"). The app shows it as 你要找：“…” and never shows `said`. Claude skipped (off, over cap, failing) → `heard` = `said`. Cache key `ai:voice:v2:` (v1 entries had no `heard`).
- Whisper (`@cf/openai/whisper-large-v3-turbo`, Workers AI, **no language forced**, `vad_filter`) → Traditional → Simplified (`src/t2s.ts`) → Whisper's subtitle-credit hallucinations dropped → Claude (`aiVoice`: the place(s) the person wants, 1–3 `queries`, and a tidied `said`; KV cache keyed on the hashed normalised transcript, 30 days; the smart-search per-client limit and `AI_DAILY_CAP`).
- Claude off, over its cap or failing → still 200 with `queries: [said]`, `heard: said`. Nothing heard → `{"said":"","heard":"","lang":"…","queries":[]}`.
- Errors: `413 too_large` (declared or streamed size), `415 unsupported_type`, `400 too_short` (< 200 bytes), `405`, `429 rate_limited` (10 clips/min per IP, `Retry-After`), `429 voice_cap` (`VOICE_DAILY_CAP` clips per Singapore day, default 500), `502 voice_failed` / `504 voice_timeout` (Whisper, 10 s). The app falls back to the browser's Web Speech on 429/5xx/offline.
- Fixture mode or no `AI` binding: the canned `{"said":"我要去 Toa Payoh 巴刹","heard":"Toa Payoh 巴刹","lang":"zh","queries":["Toa Payoh"]}` (no Whisper, no Claude, no cap).
- Privacy: the audio is only in memory for the Whisper call, never stored or logged; the transcript is never logged (log lines: `voice <reason>`).

## GET /api/search?q=[&alt=…&alt=…][&step=1]
OneMap elastic search (token sent when available). `q` 1–100 chars. Each OneMap lookup is cached 24 h per lower-cased, whitespace-collapsed term (`Cache-Control: private, max-age=86400`; `X-Cache` = the lookup for `q` itself).
```json
{"results":[{"name":"Bishan MRT Station","address":"17 Bishan Place Bishan MRT Station Singapore 579842","postal":"579842","lat":1.351018,"lng":103.850057,"via":"direct"}],"didYouMean":false}
```
- `name`: BUILDING, else "BLK ROAD", else SEARCHVAL; title-cased, keeping MRT/LRT/HDB and codes like (NS17).
- `postal`: 6 digits or `""`. Deduped on name+postal; max 10.

**1.1 smart search** (backward compatible: new fields only):
1. **Aliases** (`src/shared/src/alias.ts`, curated table + official Chinese station names): `q` is normalised (case, spaces, full-width, basic traditional → simplified, spelled-out letters "K K H" → "kkh", zh fillers "去…"/"…站") and expanded into ≤ 5 OneMap terms (e.g. `KKH`/`KK医院`/`竹脚医院` → "KK Women's and Children's Hospital", `牛车水`/`niu che shui` → Chinatown, `guan yin`/`观音堂` → Kwan Im Thong Hood Cho Temple, `amk ave 3` → "ang mo kio ave 3"). Alias hits come first, then the direct OneMap hits for `q`.
2. **Voice alternatives** — `alt` (repeatable, ≤ 2 used, each ≤ 100 chars): the other speech-to-text candidates. Only when `q` found < 2 results, each alternative is searched the same way (aliases + OneMap, **never** Claude) until there are 2.
3. **Claude rewrite** — only when there are still < 2 results, fixture mode is off and `ANTHROPIC_API_KEY` is set: ONE call per request (with `q`, never the alternatives) to `claude-opus-5-5` (structured output `{terms: 1–5 × ≤ 60 chars, confidence}`, effort low, 4 s timeout, no retries, server-side refusal fallback), then OneMap for each term (≤ 5, parallel, cached). **Sent: the query text only** — no location, ids, IP or headers. Rewrites are cached 30 days in `TOKEN_KV` under `ai:v1:<sha-256 of the normalised query>` (no search text stored); refusals are cached as "no rewrite". Skipped (plain results, still 200) when: over the per-client limit (20/h), over `AI_DAILY_CAP` per Singapore day (default 300, counter `ai:cap:<YYYY-MM-DD>` in KV), timeout, refusal, API error. Logs carry one redacted word (`ai_rewrite timeout|refusal|rate_limited|over_cap|api_error_<status>|…`), never the query.
- `via` per result: `"alias"` (curated table), `"direct"` (OneMap on the typed/spoken text or an alternative), `"ai"` (Claude rewrite).
- `didYouMean`: `true` when the AI hits come from 2+ different rewrite terms (several distinct places: show "Did you mean…"), else `false`.
- `usedAlternative` (only when set): the speech alternative that produced results ("You said: …").
- `alias` (1.1 UI, only when set): `{zh?, en}` display names when `q` is an alias of ONE place and that alias found hits (the "“KKH” means …" line). Not for two-place aliases (AMK = station + interchange), kinds of place or chains.
- `guess` (1.1 UI, only when set): the one rewrite term that found places ("Showing places for …").
- `step=1` (1.1 UI two-step): answers with aliases + OneMap (+ voice alternatives) only, never Claude, plus `assist`: `true` when there are < 2 results and the rewrite is on (key set, cap > 0). The PWA then sends the same query without `step` (OneMap terms are cached, so only the rewrite costs) and shows "Trying other names…" only while that second request runs (STYLE-GUIDE 6g.2).
- Fixture mode: unchanged (`{"results":[…]}` from the synthetic places, no `via`, no AI).

**1.2:**
- **Ranking (QA-71)**: the merged list is re-ordered by a deterministic score (`src/shared/src/placeRank.ts`): MRT/LRT stations, bus interchanges/terminals (+3) > hospitals, polyclinics, clinics, markets, food/hawker centres, CCs, libraries (+2) > landmarks (parks, malls, temples, museums, schools…, +1) > other (0) > tenant/shop entries (7-Eleven, Cheers, ATMs, kiosks, cafés…, −2, checked first because they often end in "MRT Station"); +4 for a name equal to `q`, +1 for a name starting with `q`; +2 for an alias hit. Ties keep the incoming order (alias, then OneMap relevance).
- **Casing (QA-68/69)**: `HQ` stays upper case; brands keep their own case (`VivoCity`, `JCube`, `NParks`; `src/shared/src/names.ts`). The OneMap cache key is now `search:v2:` so 1.1 entries are not served; the PWA adds `&v=2` (ignored here) so browser/SW caches miss too.
- **Aliases (QA-70)**: `poly` after a polytechnic's name (`ngee ann`, `temasek`, `singapore`, `republic`, `nanyang`) → polytechnic; `np`/`sp`/`rp`/`nyp` are curated polytechnic keys; every other `poly` is still a polyclinic.

**1.3 "Chinese & typo search"** (backward compatible: one new `via` value, one new optional field):
- **Order**: exact alias → OneMap direct → **fuzzy** → Claude rewrite.
- **zh place DB** (`src/shared/src/alias-zh.ts`, generated from `docs/research/zh-place-names.json`, high + medium = 724 rows; low rows are not used): the simplified name, its traditional form (the normaliser folds traditional characters seen in the DB) and its toneless pinyin are whole-query alias keys → the verified OneMap term. Lowest priority: curated, station and dialect keys keep their meaning. Community clubs accept either suffix (民众俱乐部 / 民众联络所). A Latin key that spells the start of the English name ("bi shan") stays out.
- **Fuzzy** (`src/shared/src/fuzzy.ts`, pure, Worker-only): runs only when `q` (then each `alt`) has **no exact alias hit** and there are < 2 results. Chinese: characters → toneless pinyin (generated table, all readings) → compared unit by unit with alias keys of the same length (or the start of a longer key, one point worse): same sound first; Singapore-Mandarin near sounds (zh/z ch/c sh/s an/ang en/eng in/ing n/l f/h) and handwriting look-alikes only when no same-sound key matches; at most half the characters may differ. English / Latin pinyin: Damerau-Levenshtein ≤ 1 (keys ≤ 6 letters) / ≤ 2 (longer) against Latin alias keys and English place names; a known place name is never rewritten. Mixed zh + en ("去 KK 医园"): each unit by its own rule. ≤ 3 suggested places; OneMap is searched for each place's first term (cached) and ≤ 3 rows per place are merged.
- Fuzzy hits carry `via: "fuzzy"` and set `didYouMean: true` — they are a "Did you mean" list, **never auto-routed**. When fuzzy found hits, Claude is not called and `step=1` answers `assist: false`.
- `suggestions` (only when set): `[{zh?, en, kind}]`, the places the fuzzy layer took `q` for, best first; `kind` = `same_sound` | `near_sound` | `lookalike` | `spelling` (for the "你是不是要找 X？/ Did you mean X?" line).
- **QA-79**: tenant rows sharing a building ("Blood Bank Dhoby Ghaut MRT Station", "Dao Dao …") collapse under it: when the building is listed (its own row, or "B (CC1)" / "B Exit A"), its tenants go after every other result; otherwise the best tenant stands in for it and the rest go to the end (`collapseTenants`, `src/shared/src/placeRank.ts`).
- `via` values are now `"direct"` | `"alias"` | `"ai"` | `"fuzzy"`. The PWA's search cache key is `&v=4`.

**2.0 "Calm and big"** (backward compatible: two optional fields per row):
- **Bilingual plate (M7 D4, AC 24)**: each result row may carry `zh` (official Chinese name) and `zhSource`: `"station"` (station table, e.g. "Bishan MRT Station" → "碧山"), `"zhdb"` (1.3 zh place DB, high + medium rows only, matched on the row's OneMap term or English name; colloquial names such as 四马路 are never plates), `"alias"` (curated single-place alias zh). Exact match after folding case/spacing/punctuation and OneMap's trailing code box "(NS17 / CC15)". No match → no `zh` (never machine-translated). Added after the OneMap cache, so the `search:v2:` key is unchanged; the PWA bumps its own cache key to `&v=5`. Fixture-mode rows get `zh` the same way. Shared code: `@howtogo/shared/plate` (Worker-only).
- **QA-83 (AC 25)**: OneMap heritage markers ("H.S. of …", "… (Historic Site)") score −3 and always sort after every other row, whatever alias bonus they carry, and never get a `zh`.

## GET /api/route
`?start=lat,lng&end=lat,lng&date=MM-DD-YYYY&time=HH:MM:SS&mode=TRANSIT|BUS|RAIL&maxWalkDistance=<0..5000>&numItineraries=<1..5>`
- `date`/`time` default to now in Singapore time; `mode` defaults to TRANSIT; `numItineraries` to 3; `maxWalkDistance` omitted if absent.
- Proxies OneMap `api/public/routingsvc/route?routeType=pt&...` and returns the **raw OneMap JSON body unchanged** (the shared engine normalises it). Note: OneMap may answer 200 with an error object (e.g. no route); that is passed through too.
- Cached 2 min (`max-age=120`) keyed on coords rounded to 4 dp (~11 m), date, time truncated to the minute, mode, maxWalkDistance, numItineraries.
- Errors: `invalid_coordinates`, `out_of_bounds`, `invalid_date`, `invalid_time`, `invalid_mode`, `invalid_max_walk`, `invalid_num_itineraries`.
- **No service at this time (2.0.3):** OneMap answers a non-2xx when nothing runs at the requested time (seen at 02:30 SGT for RAIL and TRANSIT; the same route at 10:00 is 200), and its status cannot be told apart from an outage. So when the requested Singapore time (`time`, default now) is 00:30–05:30 and OneMap answered with a 4xx/5xx, the Worker returns `404 {"error":{"code":"no_service_now",...}}` (`no-store`, not counted as an upstream failure). Timeouts/network errors, and any failure outside that window, stay `502 upstream_unavailable`. Decision: `isNoServiceNow` in `@howtogo/shared/no-service`.

## GET /api/revgeocode?lat=&lng=
OneMap revgeocode (`buffer=50&addressType=All`); the location is rounded to 5 dp before it is sent and cached (1 h, `max-age=3600`).
```json
{"name":"Bishan Community Club","address":"51 Bishan Street 13 Bishan Community Club Singapore 579799","postal":"579799"}
```
1.2 (QA-73): prefers the nearest entry with a BLOCK and a 6-digit POSTAL (then any postal, then a building name, then a road); when that entry has no building name, the nearest estate/building-only entry is returned as `estate` (a secondary line), e.g. `{"name":"676A Woodlands Drive 71","address":"676A Woodlands Drive 71 Singapore 731676","postal":"731676","estate":"Admiralty Grove"}`. Cache key `revgeo:v2:`. `404 not_found` when nothing is within 50 m **and** no bus stop is within 150 m.

2.0.4-rc.2 (driver card "I am here" fallback): when OneMap has no address, the nearest bus stop with coordinates within 150 m of the point, from the stop index (see `/api/stops`; the index lines now end with `lat,lng`, header `"geo":1`; an index without them is still served and rebuilt), is returned instead: `200 {"name":"","address":"","postal":"","stop":{"code":"46971","name":"Blk 693B","road":"Woodlands Ave 6","m":40}}` (`max-age=300`). Fixture mode adds `stop` from the synthetic fixture index (4 stops, approximate coordinates: Toa Payoh Int, Tan Tock Seng Hosp, Blk 215 Ang Mo Kio Ave 1, Ang Mo Kio Int).

`&blocks=1` (1.2, QA-72/73 "Which block?"): `200 {"blocks":[{name,address,postal,lat,lng}…]}` — the distinct addressable blocks (BLOCK + 6-digit POSTAL) within 150 m, nearest first, ≤ 8 (cached 1 h under `blocks:v1:`). Fixture mode: `{"blocks":[],"sample":true}`. Fixture mode: empty strings plus `"sample":true` (see Fixture mode).

## GET /api/bus-arrival?stop=<5 digits>[&service=<no>]
LTA DataMall BusArrival v3 (own key; else via the `LTA_PROXY` service binding, same output). Upstream cached 20 s per stop; `etaMin` is recomputed on every request.
```json
{"stop":"53009","fetchedAt":"2026-11-17T06:00:00.000Z","services":[
  {"no":"162","operator":"SBST","next":[{"etaMin":4,"load":"SEA","wheelchair":true,"deck":"double","monitored":true,"lat":1.3502,"lng":103.8487}]}
]}
```
- `monitored` (M3 AC 4): `true` when LTA's `Monitored` is 1 (time from the bus's GPS → "Live"); `false` when 0 or missing (time from the timetable → "约 / about", hollow dot, never "Live").
- `etaMin` = floor((EstimatedArrival − now)/60 s), never below 0. **0 means "Arr"** (arriving).
- `load`: SEA (seats available) / SDA (standing available) / LSD (limited standing); `SEA` if LTA leaves it blank.
- `wheelchair`: `Feature == "WAB"`. `deck`: SD→single, DD→double, BD→bendy.
- `lat`/`lng` only when LTA reports a real position (not 0.0).
- `fetchedAt`: when the Worker fetched LTA (show "updated x s ago"). Via the proxy: the proxy's `PolledAt` (if earlier), so its edge-cache age counts toward "stale".
- Services sorted numerically (13, 162, 410W). Empty slots are dropped, so `next` has 0–3 entries.

## GET /api/stops?codes=<code>[,<code>…]   (2.0, M7 D1)
Sign-card data for bus stops from the stop index (LTA BusStops/BusRoutes via the `LTA_PROXY` binding, refreshed on demand). Never calls LTA or the proxy on the request path.
```json
{"asOf":"2026-11-27T19:17:04.000Z","stops":[
  {"code":"52009","name":"Toa Payoh Int","road":"Lor 6 Toa Payoh","services":["8","13","26","139","232","410W"]}
]}
```
- `codes`: 1–12 distinct 5-digit codes, comma-separated (duplicates folded) → else `400 invalid_codes`. The PWA sends every boarding and alighting stop of the chosen itinerary **once** (`busStopCodes(it)` in `@howtogo/shared/signs`) and stores the body in the active trip (`trip.v1.signs`) for offline use.
- `name` = LTA BusStops `Description` (the pole text); `road` = `RoadName` (left out when empty); `services` = distinct `ServiceNo` from BusRoutes for that stop, numeric order (8, 13, 139, 410W), left out when LTA lists none. Unknown codes are simply absent.
- `asOf`: when the index was built; `null` with `stops: []` when there is no index yet (first build still running, or the proxy unavailable). Every card then uses the M7 D1 missing rules.
- `Cache-Control: private, max-age=86400` (`max-age=300` while there is no index). Shared rate-limit bucket.
- Fixture mode: a SYNTHETIC index for the fixture trips' stops (52009, 50111, 54261, 54009), `X-Fixture: 1`, `no-store`.

**Index source and refresh (2.0.1, `src/stops.ts` + `src/stops-scan.ts`). No cron, no LTA calls.** The index is built from the owner's `whereisthebus-lta-proxy` Worker over the `LTA_PROXY` service binding: `GET /cache/status` (`lastUpdated`), `GET /bus-stops` (≈ 0.7 MB) and `GET /bus-routes` (≈ 6 MB), the LTA DataMall BusStops/BusRoutes arrays it refreshes nightly. **On demand:** after answering `/api/stops`, `/api/route` or `/api/bus-arrival`, the Worker may run ONE build step in `ctx.waitUntil` (never awaited by the response; at most one per isolate at a time) when the index is missing, older than 24 h, of an older version, or the proxy's `lastUpdated` is newer. A build is ~16 small steps (3 × a 250 KB window of `/bus-stops`, 8 × an 800 KB window of `/bus-routes`, 5 × one stop-code group of the index), each ≤ 25 subrequests and ≈ 5–8 ms CPU on the dev host (`node src/worker/scripts/bench-stops.mjs`; a full `JSON.parse` of the routes would be ≈ 45 ms); no step holds more than one window (≈ 3 MB peak). A KV lock (`stops:v2:lock`, TTL 60 s) keeps steps apart; a repeated step is harmless. A source change during a build (new `lastUpdated`, a different dataset length, a window not on a record boundary, a missing part) restarts it. **The proxy unavailable / 503 / "Cache not populated":** the step stops, the previous index stays and is served, the lock is kept 10 min as back-off; with no previous index every card omits services (never invented). A routes dataset without one usable row never publishes. KV: `stops:v2` = `'{"v":2,"asOf","sourceLastUpdated","count"}'` + one TSV line per stop (`code\tname\troad\tsvc,svc`, read with `indexOf`, no parse on the request path), `stops:v2:meta` = `{v, asOf, sourceLastUpdated, count}`, `stops:v2:build` + `stops:v2:part:<build>:*` (TTL 1 day). Writes ≈ 65 per build (≤ 1 build/day). A fresh check costs 3 KV reads + 1 proxy status call, no writes, at most hourly per isolate. Logs: `stops_index_step <stops|routes|index|restart> <counts>`, `stops_index_built <count>`, `stops_proxy_error <path> <status>` — no stop codes or request data. The index text is kept in isolate memory for 1 h (5 min while missing).

## GET /api/alerts
LTA `TrainServiceAlerts` (API guide v6.11 §2.11), cached 60 s.
```json
{"status":"disrupted","minor":false,
 "lines":[{"line":"NEL","direction":"Punggol","stations":["NE1","NE3"],"freePublicBus":["NE1","NE3"],"freeBusIslandWide":false,
           "freeShuttle":["NE1"],"shuttleDirection":"Punggol"}],
 "messages":[{"text":"1710hrs: NEL - No train service ...","createdAt":"2026-11-17T17:10:28+08:00"}]}
```
- `status` is `disrupted` if LTA Status = 2 or any segment is affected, otherwise `normal`.
- `minor` (M3 AC 24): `true` when `status` is `normal` but LTA published a message (minor delay, planned works) → quiet info line on Home, no banner.
- `line` is upper-cased (`NSL`, `EWL`, `NEL`, `CCL`, `DTL`, `TEL`, `BPL`, `STL`, `PTL`). `stations`, `freePublicBus`, `freeShuttle` are station codes only: LTA's `|` (interchange) and `;` (shuttle area) delimiters and `*` marks are flattened, duplicates removed. Map codes to zh names with the shared data table.
- `freeBusIslandWide`: LTA said "Free bus service island wide" instead of listing stations.
- `shuttleDirection`: `Both`, a terminus name, or `""`.
- `messages[].createdAt` is ISO with `+08:00`, or `null` if LTA's date is unreadable. Key dismissals on it.
- Robust to LTA's Jan 2026 "minor revisions": `value` as an array and single objects instead of arrays are accepted.

## GET /api/lifts
LTA `v2/FacilitiesMaintenance` (API guide v6.11 §2.23: ad hoc lift maintenance in MRT stations), cached **5 min** (`max-age=300`). Same error rules as the other LTA routes (`503 not_configured` without a key, `502 upstream_unavailable`, no upstream body).
```json
{"fetchedAt":"2026-11-17T06:00:00.000Z",
 "lifts":[{"line":"NEL","station":"NE12","stationName":"Serangoon","liftId":"B1L01","desc":"Exit B Street level - Concourse"}]}
```
- One entry per lift under maintenance **now**. The v2 API has no start/end dates (only the retired v1 had them).
- `station`: station code (rows without a valid code are dropped). `stationName`: LTA's English name; the PWA should show the zh name from its own table by code.
- `liftId`: optional in LTA's data → `null` when absent. `desc`: LTA's `LiftDesc` (exit/level text, English).
- `fetchedAt`: when the Worker fetched LTA. M3 AC 31: the "lifts OK" fact needs `fetchedAt` < 15 min old.
- Sorted by station code (numeric-aware), then lift id; duplicates removed.

## POST /api/telemetry (M5 §I, anonymous error counts)
Body: a JSON array of 1–20 rows `{"v":"1.0.0","code":"api_timeout","screen":"routes","n":2}` and nothing else (shared `parseTelemetry`, `src/shared/src/telemetry.ts`): `code` from the fixed client enum, `screen` a router screen id, `n` an integer 1–1000, body ≤ 2 KB. Any extra field or unknown value → `400 invalid_telemetry`, nothing stored. `204` on success. Per IP 12 reports/hour (in-memory, hashed, never stored) → `429`. Rows are filed in the `Stats` Durable Object under the Singapore day they arrive (day × version × code × screen → n), deleted after 90 days. The Worker adds its own rows (`screen:"worker"`): upstream OneMap/LTA 4xx/5xx/timeouts, token renewals, share creates/ends, rate-limit hits.

## GET /api/stats?days=N (owner only)
`Authorization: Bearer <STATS_TOKEN>` (Worker secret, ≥ 16 chars) → `{"days":7,"rows":[{"day","v","code","screen","n"}]}`, `no-store`; `days` 1–90 (default 7). Without the secret, without the header or with a wrong token → plain `404 not_found`.

## Live trip sharing
One Durable Object per share id. The id is 12 base62 characters (~71 bits). The owner token is 32 random bytes in base64url, and only its SHA-256 hash is stored.
Lifetime: `SHARE_TTL_HOURS` (default **4**, clamped to 1–24). When the owner reports `arrived`, the share **auto-ends 30 min later** (alarm at `min(expiresAt, arrivedAt+30 min)`). Switching back to another status cancels that.
**Test-only TTL (M4 OQ6):** `SHARE_TEST_TTL_SECONDS` (whole seconds, 1–86400) replaces the lifetime **only** when `ENVIRONMENT = "test"`, which is set solely in `wrangler.toml` `[env.test]` (`wrangler dev --local --env test`, 90 s). `test/config.test.ts` fails if either appears outside `[env.test]`.

### POST /api/share
Body `{"destName":"Bishan MRT Station","lang":"zh","senderName":"妈妈","senderPhone":"+6591234567"}`.
- `destName` 1–120 chars: the destination **name only**; no destination coordinates are accepted or stored (M4 OQ4). Help-only share: `"我在这里"`.
- `lang`: a code like `zh`, `en` or `zh-SG`, default `zh`.
- `senderName` (optional, 1–40 chars after trim): how family calls the sender. `400 invalid_sender_name`.
- `senderPhone` (optional, E.164 `+` and 7–15 digits, no spaces; the app turns SG 8 digits into `+65…`): only send it if the senior allowed it (OQ3). Shown to viewers while the share is live, removed from storage the moment it ends. `400 invalid_sender_phone`.
- `429 rate_limited` after 10 creates per IP per hour (the app's Help falls back to a plain WhatsApp/SMS text, AC 47).
→ `201 {"id":"aB3dE5fG7hJ9","ownerToken":"<43 chars>","viewPath":"/t/aB3dE5fG7hJ9","expiresAt":"2026-11-17T10:00:00.000Z"}`
Keep `ownerToken` on the device only; it is never shown again.

### PUT /api/share/:id   (Authorization: Bearer <ownerToken>)
Body `{"lat":1.35,"lng":103.82,"acc":12,"heading":90,"speed":1.2,"etaISO":"2026-11-17T07:30:00Z","stepText":"Take bus 162","status":"travelling","updatedAt":1763359200000}`
- `status`: `travelling | arrived | paused | help` (exported as `STATUSES` from `src/worker/src/share.ts` for the M4 AC 10 contract test). Anything else → `400 invalid_status`.
- **Position is optional (M4):** omit `lat`/`lng`/`acc` (or send null) for a status-only update: start before the first fix (`travelling`), `paused` from a hidden page, `help` with no fix. The last known position (and its `positionAt`) is then kept. If `lat` or `lng` is given, both plus `acc` are required.
- **`step` (optional, structured; viewer review ruling):** `{"k":"walk|wait|bus|train","svc?":"139","line?":"NS","stops?":3,"place?":"…","stop?":"…","station?":"NS17","towards?":"NS28"}`. `svc` ≤ 8, `line` ≤ 4, other strings 1–80 chars, `stops` integer 0–200; unknown keys or a bad `k` → `400 invalid_step`. `station`/`towards`/`place` may be a rail station code, which the viewer names in its own language; other values are shown as sent. The viewer renders the §6e.2 pill templates from `step` and falls back to `stepText` only when `step` is absent. Status-only updates may carry it.
- `heading` 0–360, `speed` m/s, `stepText` ≤ 280 chars, `etaISO`: optional or null. Send `etaISO: null` on `arrived`.
- `updatedAt`: epoch ms or ISO, capped at server time. → `204`.
- `429 rate_limited` + `Retry-After` (seconds) if the last accepted write was < 3 s ago. The client should keep only the latest fix and resend it.
- **D-7 (M4 AC 13): `status: "help"` bypasses the 3 s limit**, capped at one help write per second (`429`, `Retry-After: 1`). A help write still counts as the last write for the 3 s limit of other statuses.
- `401 unauthorized` (missing token), `403 forbidden` (wrong token), `400 out_of_bounds|invalid_*`, `404 share_not_found`, `410 share_ended|share_expired`.

### GET /api/share/:id
→ `200` (`Cache-Control: no-store`):
```json
{"destName":"陈笃生医院","lang":"zh","senderName":"妈妈","senderPhone":"+6591234567",
 "status":"help","lat":1.35,"lng":103.82,"acc":12,"heading":90,"etaISO":null,"stepText":"在 139 号巴士上","step":{"k":"bus","svc":"139","stops":3},
 "updatedAt":"2026-11-17T02:12:00.000Z","positionAt":"2026-11-17T02:11:45.000Z","helpAt":"2026-11-17T02:12:00.000Z",
 "expiresAt":"2026-11-17T06:00:00.000Z"}
```
- `status`: `waiting` (no PUT yet; position fields `null`) · `travelling` · `paused` · `help` · `arrived` · `ended` (only in the WebSocket end message). `speed` is never exposed.
- `updatedAt`: time of the last update of any kind (use it for "x 分钟前更新" and the > 2 min "signal lost" state). `positionAt`: time of the last update that carried a position (`null` if none).
- `helpAt`: server time the current help started ("妈妈按了「帮忙」· 上午 10:12"); stays fixed across repeated help writes; `null` when not in help.
- `senderName` / `senderPhone`: as given at create, else `null`. Show "Call" only when `senderPhone` is non-null.
- No destination coordinates exist anywhere in the contract (OQ4).
- `404 share_not_found` (unknown, or already deleted after expiry), `410 share_ended` / `410 share_expired`, `429 rate_limited` (more than one GET per 5 s per IP for this share: poll at 15 s).

### GET /api/share/:id/live   (WebSocket)
Upgrade to a WebSocket. Without `Upgrade: websocket` the response is `426`. Viewers are read-only, and sending `ping` gets `pong`. At most 50 viewers per share (`429 too_many_viewers`). Because a browser can't read the status of a refused upgrade, a plain GET (no `Upgrade`) answers `429 too_many_viewers` while the share is full and `426` otherwise; the viewer page probes it after a socket closes before any message (QA-43).
Server messages:
- `{"type":"state","state":<same object as GET>}`: sent on connect and after every accepted PUT.
- On end (DELETE or arrival auto-end): `{"type":"state","state":{...,"status":"ended","lat":null,"senderPhone":null,...}}`, then close 1000 "ended". `senderName` and `destName` are kept so the page can say "妈妈已经停止分享".
- On expiry: `{"type":"expired"}`, then close 1000.
Reconnect with backoff. If the reconnect gets 404 or 410, show "trip ended". No SSE fallback yet.

### DELETE /api/share/:id   (Authorization: Bearer <ownerToken>)
→ `204`. The position and `senderPhone` are deleted immediately. A tombstone without coordinates or phone is kept so viewers get `410 share_ended`, and the alarm deletes all storage at `expiresAt`.

## Caregiver setup box (M4 AC 40–41, OQ1)
A one-time, 24 h store for an encrypted setup bundle. One Durable Object (`SetupBox`) per code. The Worker only ever sees ciphertext.

Client contract (family `/setup` page → senior app):
1. Encrypt the setup JSON in the browser: AES-GCM-256 with a random key and a random 12-byte IV. `ct` = **base64url without padding of `iv ‖ ciphertext‖tag`**.
2. `POST /api/setup` with body **exactly** `{"ct":"<base64url>"}` → `201 {"code":"aB3dE5fG7hJ9","expiresAt":"<ISO, now + 24 h>"}` (`Cache-Control: no-store`).
3. Share the link `https://<app>/s/<code>#k=<base64url raw key>`. The key lives only in the fragment, which browsers never send.
4. The senior app calls `GET /api/setup/<code>` → `200 {"ct":"…","expiresAt":"…"}` **once** (the ciphertext is deleted in the same step), decrypts locally, previews, saves. Fetch it only when the senior is about to import (opening the preview consumes it); keep the decrypted data in memory until Save/undo.

Errors:
- POST: `400 invalid_body` (anything other than the single `ct` field, e.g. a key, is refused), `400 invalid_ciphertext` (not base64url, padded, or under 28 bytes), `413 payload_too_large` (ciphertext over **4096 bytes** decoded), `400 invalid_json`, `429 rate_limited` (5 per IP per hour).
- GET: `410 setup_used` (already fetched), `410 setup_expired` (after 24 h), `404 setup_not_found` (unknown/malformed code, or more than 7 days after expiry), `429 rate_limited` (30 per IP per hour, unknown codes count too). Map to the AC 44 messages; a decrypt failure on the client means "链接不完整".
- Other methods: `405`.

Storage: `{box:{state,expiresAt}, ct}` only. The alarm deletes `ct` at 24 h whether used or not, keeps the content-free tombstone (`used`/`expired`) for 7 days so the app can show the right message, then deletes everything. The code and ciphertext are never logged.

## Android distribution (M6 AC 38–40, OQ3)
Not under `/api/`; no rate limit. Source of truth: `src/android/release-history.json` (bundled into the Worker at build time; `releases` newest LAST, each `{versionName, versionCode, date: "YYYY-MM-DD", size: <bytes>, sha256: "<64 lower-case hex>", path: "/android/howtogo-<v>.apk"}`, written by `scripts/android/stage-apk.mjs`). A release is **available** only when the last entry is valid AND the Worker's static assets hold `/android/howtogo-<versionName>.apk` with the recorded size (staged into `src/web/dist/android/`; no R2, Director ruling). `latest.json` also returns `path`.

### GET /android/latest.json
`200 {"versionName":"1.0.1","versionCode":1000100,"sha256":"…","size":1694285,"date":"2026-12-01"}`, `Cache-Control: public, max-age=300`. Not available → `404 {"error":"not_available"}` (`max-age=60`). CORS and security headers as the API (the app WebView origin `https://localhost` is in `ALLOWED_ORIGINS`); `OPTIONS` preflight as the API.

### GET /android/howtogo-<versionName>.apk
Serves the static asset `/android/howtogo-<versionName>.apk` (and `.apk.sha256`, `text/plain`) through the Worker, only for versionNames in the history. `Content-Type: application/vnd.android.package-archive`, `Content-Disposition: attachment; filename="howtogo-<v>.apk"`, `Content-Length`, `ETag`, `X-Content-Type-Options: nosniff`, `Cache-Control: public, max-age=31536000, immutable`; `Range` is passed to the assets (a `206` + `Content-Range` is kept; otherwise the full file); `HEAD` supported. Unknown version, no ASSETS binding (the `--embed` variant) or a missing file → `404`.

### GET /android (and /android/)
The W-A download page (STYLE-GUIDE 6h.9), server-rendered: `?lang=zh|en` else `Accept-Language`, `?from=<x.y.z>` adds the update line, iPhone/iPad/iPod UA → the iPhone state, unavailable → "download not available". `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer`, CSP `default-src 'none'` with a per-response nonce for its one style and one script, no third-party requests (QR code drawn server-side). Production redirects workers.dev to the custom domain like other pages. Other `/android/*` paths → `404`.

## Fixture mode (AC 21, dev/QA only)
With `FIXTURE_MODE=1` (`npm run dev:fixtures -w @howtogo/worker`, i.e. `wrangler dev --var FIXTURE_MODE:1`) no credentials are needed and nothing is sent upstream. Input validation still applies. Responses carry `X-Fixture: 1` and `Cache-Control: no-store`.
- `/api/route`: one of 5 SYNTHETIC OneMap plans (3 from `@howtogo/shared/fixtures`, 2 in `src/worker/fixtures/trips.ts`): Toa Payoh → TTSH, Bishan → Raffles Place, Ang Mo Kio → TTSH, Jurong East → NUH, Bedok → Changi General Hospital. The trip whose destination (then origin) is nearest the request is picked (`X-Fixture-Trip: <name>`) and re-timed to start at the requested date/time.
- `/api/search`: the 9 fixture places, matched on name, address, postal code or Chinese alias (e.g. `陈笃生`, `樟宜`).
- `/api/revgeocode`: `200 {"name":"","address":"","postal":"","sample":true}` for any valid point (QA-59 ruling: sample mode never names a real position; the app shows "我的位置 / My location" and a sample-mode note). The coordinates are not used.
- `/api/bus-arrival`: the BusArrival v3 fixture for any stop, times moved so buses arrive in the next minutes.
- `/api/voice` (2.0.5): the canned `{"said":"我要去 Toa Payoh 巴刹","heard":"Toa Payoh 巴刹","lang":"zh","queries":["Toa Payoh"]}` for any audio clip (size/type/rate rules still apply).
- `/api/alerts`: `normal`. `/api/lifts`: SYNTHETIC outages at Bishan NS17 (Exit A), Buona Vista CC22 and Serangoon NE12.
- **Scenarios (M3 AC 39):** add `?fixture=<name>` (ignored outside fixture mode; unknown name → `400 invalid_fixture`):
  `/api/bus-arrival`: `live` (default; includes `monitored:false` and an `LSD` bus) · `empty` (every service, no times) · `not_configured` (503).
  `/api/alerts`: `normal` (default) · `minor` (Status 1 + message) · `disrupted` (NSL NS16–NS20, free bus + shuttle) · `not_configured`.
  `/api/lifts`: `outage` (default) · `none` · `not_configured`.
Never set `FIXTURE_MODE` in the production `wrangler.toml`. Without it and without credentials, route/revgeocode answer `503 not_configured`.

## Privacy
No coordinates, tokens, credentials, IPs, share ids, setup codes, ciphertext, phone numbers or names are logged. Logs carry only an event name, the upstream path and the status (checked by `test/logs.test.ts`, M1 AC 18 and M4 AC 49). Voice clips (2.0.5) are held in memory for one Whisper call and never stored or logged; transcripts are not logged. Share state lives only in its Durable Object and is deleted at end or expiry; the setup ciphertext lives only in its SetupBox and is deleted on first read or at 24 h.
