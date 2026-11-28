# Basemap sharpness on high-density phones

Researched 2026-11-28. Scope: why the OneMap raster basemap looks soft on ~3× DPR phones, and what we can do without shrinking labels (seniors need the current label size or larger). No code was changed.

## TL;DR

- OneMap offers **no vector tiles, no MapLibre vector style, and no 512 px or @2x raster tiles**. Every variant we probed is 256×256 PNG.
- But OneMap's `*_HD` styles are **not** the same image as the plain styles. They draw **labels about 1.6–1.7× larger** (and drop clutter such as building footprints) on the same 256 px tile and the same geometry. That makes them a ready-made "retina" tile set. Display `Default_HD`/`Night_HD` with `tileSize` ≈ **160** (instead of 256). Labels then come out at about today's CSS size, with **~1.6× the pixel density**. At `tileSize: 128` you get 2× density with labels ~0.83× today's size.
- Recommendation: **Option A, OneMap HD tiles at tileSize ~160**, about 4–6 h including a device A/B test. Keep an OSM vector basemap (OpenFreeMap / self-hosted Protomaps) as the plan B. It would give perfect sharpness and full label-size and Chinese-label control, but costs 2–4 days and adds licence and data-mixing questions.

## 1. What OneMap actually offers

Sources: the OneMap maps docs (<https://www.onemap.gov.sg/docs/maps/>), OneMap TileJSON, and live probes on 2026-11-28 using only public tile URLs and a generic `HowToGo/1.0` User-Agent.

| Finding | Evidence |
|---|---|
| Raster styles: Default, Original, Grey, GreyLite, Night, LandLot | docs/maps page |
| HD variants exist for **Default_HD, Night_HD, Grey_HD, Original_HD**. GreyLite_HD and LandLot_HD return 404 | probes |
| HD tiles are **256×256**, z11–z19, with the same bounds | PNG header; the official TileJSON `Default.json` itself points at `Default_HD` with `minzoom 11`, `maxzoom 19` |
| No @2x, `_512` or `_2x` URLs (all 404). No vector style (`/maps/json/vector/...` returns 404). The only style JSON is a *raster* Mapbox style | probes, docs |
| WMS/WMTS also exist, still raster | docs |
| **HD tiles = bigger labels, same geometry.** On the same z16 tile, the label line pitch is 12 px (Default) vs ~19.5 px (HD), and cap height is 7 px vs ~12 px. That is about **1.6–1.7×**. At z17, HD road names are about 2× and building footprints are omitted | pixel measurement of `Default` vs `Default_HD` tiles 16/51661/32524 and 17/103338/65061 |
| Caching: `Cache-Control: max-age=14400` (4 h), `Access-Control-Allow-Origin: *` | response headers |

**Terms** (OneMap Terms of Use, <https://www.onemap.gov.sg/legal/termsofuse.html>, and the docs page):
- "By using our base map services, you MUST include the OneMap logo and attribution." Copyright notices must not be removed or obscured (cl. 3(b)(ii)). We already comply (C1-A credit).
- The licence is "non-transferable, non-exclusive, royalty-free, revocable". No fee today, but SLA may introduce charges. API use requires registration and the Developer Agreement (we have a token for search). Tiles need no token.
- Clause 3(b)(i) restricts **storing/downloading** SLA Data and **"combining or integrating SLA Data with any other materials"** without permission. This matters for Option C below, and arguably already for the offline corridor tile cache. It is worth one email to SLA to confirm.
- No published rate limit for tiles was found.

## 2. Why it is soft, and why `pixelRatio` tricks don't help

- MapLibre picks the raster tile zoom as `round(zoom + log2(512 / tileSize))` (`coveringZoomLevel` in `src/geo/projection/covering_tiles.ts`; raster sources set `roundZoom = true`). With `tileSize: 256`, one tile pixel covers 1 CSS px at integer zoom. On a 3× phone that means 3×3 device pixels per tile pixel, so it is upscaled and soft. At fractional zooms a tile is shown at 0.71–1.41× on top of that (worst at x.5).
- The map option `pixelRatio` only sets the canvas backing-store resolution. It already defaults to `devicePixelRatio`, and tile selection ignores it. Raising it adds no detail, and lowering it makes things softer. CSS-scaling the canvas has the same problem: **there is no raster trick that adds detail the tile doesn't contain.** The only levers are (a) fetch more tile pixels per CSS px (a smaller `tileSize`, i.e. overzoom) or (b) use vectors.
- Overzooming the *plain* tiles (`tileSize: 128`) halves labels because their labels are drawn for 1:1 display. The HD tiles break that link: their labels are pre-enlarged about 1.65×.
- `tileSize` does not have to be a power of two. The formula above is continuous, so 160 or 176 works and only shifts the zoom at which each tile level is chosen.
- `raster-resampling: nearest` gives crisper but jagged edges. It is not recommended for seniors.

## 3. Options

Label size is relative to today's (`Default`, `tileSize 256`). Sharpness is tile pixels per CSS px (today 1.0; a 3× phone could use 3.0).

| # | Option | Sharpness | Label size control | zh labels | Cost | Licence / attribution | Effort | Risks |
|---|---|---|---|---|---|---|---|---|
| A | **OneMap `Default_HD`/`Night_HD`, `tileSize` ≈ 160** | ~1.6× (still raster, but visibly crisper) | Coarse. Tune with `tileSize`: 176 gives labels ~1.1× and density 1.45×; 160 gives ~1.03× and 1.6×; 128 gives ~0.83× and 2× | No (OneMap labels are English; same as today) | Free. ~2.5× more tile requests per view (more, smaller-footprint tiles) | Unchanged: same OneMap source and same credit | **4–6 h** (source config, zoom-range checks, offline corridor zoom shift, A/B on a 3× phone) | Tile max z19 is reached at map zoom ~17.3, beyond which it overscales. App max is about 16.5, so OK. The map shows the next tile level's content (more streets) at a given zoom, though HD drops buildings, so clutter is about the same. The offline corridor pre-cache must fetch zooms +1/+2 (more tiles; the cl. 3(b) storage question). Grey/Night parity: Night_HD exists |
| A′ | A plus snapping settled zooms (fitBounds/flyTo end) to integer or "round-friendly" zooms | A + avoids the 1.41× fractional upscale | same | No | Free | Unchanged | +1–2 h | Framing gets slightly looser (zoom floored) |
| B | Plain OneMap tiles, `tileSize 128` | 2× | Labels **0.5×**. Rejected by brief | No | Free | Unchanged | 1 h | Unreadable for seniors |
| C1 | **OpenFreeMap** public vector tiles (OpenMapTiles schema) + MapLibre style | Perfect at any DPR | Full: any `text-size`, halo, density per layer | **Yes**: OpenMapTiles carries `name:zh`, `name:zh-Hans`, `name:zh-Hant`. Coverage depends on OSM tagging in SG (good for MRT, major roads and estates; patchy for small streets, which fall back to `name`) | Free, no key, no request limits. Donation-funded, **no SLA** | ODbL: show "OpenFreeMap © OpenMapTiles Data from OpenStreetMap" (MapLibre attribution control). OneMap logo no longer required for the basemap, but SLA terms on **combining** OneMap search results/data with other materials need confirming | **2–3 days**: style authoring for seniors (big labels, bilingual), dark theme, attribution UI, offline caching rewrite (vector tiles + glyphs + sprites), QA | Third-party uptime with no SLA. Style work. OSM data quality differs from OneMap (bus stops, block numbers). Possible SLA-terms issue. Offline cache logic changes |
| C2 | **Protomaps PMTiles, Singapore extract, self-hosted** on Cloudflare R2 (or split into Workers static assets) | Perfect | Full (`@protomaps/basemaps` style, editable) | **Yes**: `name:zh-Hans` / `name:zh-Hant` supported with a localized style, falling back to `name:en` | R2 free tier: 10 GB-month storage, 10M Class B reads/month, free egress, so effectively $0 at our scale | ODbL + Protomaps (BSD) attribution "© OpenStreetMap" | **3–4 days** (C1 plus extract pipeline, monthly refresh, hosting) | **Size**: no published SG figure. A comparable Berlin full-zoom extract is ~84 MB, so expect roughly 40–90 MB at z15. That is **over the 25 MiB per-file Workers static-asset limit**, so it must go on R2 (one object, served via a Worker or `pmtiles` range requests) or be unpacked to ~3k `{z}/{x}/{y}.pbf` files (fits the 20k-file free limit, but every refresh is a redeploy). Data goes stale without a refresh job. Same SLA-terms question |
| C3 | MapTiler / Stadia free tiers | Perfect | Full | Yes (OpenMapTiles-based) | MapTiler Free: 5k sessions/month, 100k API requests, non-commercial or prototyping only, logo not removable, **service pauses** when over. Stadia Free: 200k credits/month, **commercial use not allowed** | ODbL + vendor attribution | 2–3 days | Hard caps (the map disappears mid-month), sign-up/key required (the key is exposed client-side), commercial restrictions. **Not recommended** |
| D | Hybrid: OSM vector **label layer only** over OneMap HD raster | Labels perfect, background ~A | Full for labels | Yes | as C1/C2 | Both attributions. Mixing is most clearly "combining SLA data with other materials" | 3–4 days | Duplicate or misaligned labels (raster already has labels). Not recommended |

## 4. Recommendation

1. **Do Option A now** (plus A′ if cheap). Switch tile URLs to `Default_HD` / `Night_HD` and set `tileSize: 160`. Check that `minzoom`/`maxzoom` still bracket the app's zoom range (z11 tiles are chosen from map zoom ~9.3, z19 at ~17.3). Shift the offline corridor pre-cache zooms by +2 (z = map zoom + log2(512/160) ≈ +1.7). Then A/B on a real ~3× phone at 144 / 160 / 176. **Acceptance:** street-name cap height ≥ today's in CSS px (measure in a screenshot), and visibly crisper edges. The data, credit and terms position all stay as they are today.
2. If seniors or the field test still find A soft or want **Chinese map labels**, plan **Option C1** (fastest vector path) with **C2 as the self-hosted fallback** if OpenFreeMap's no-SLA status is a concern. Before starting either, email SLA (OneMap) to confirm that showing OneMap search/geocode results on a non-OneMap basemap is allowed under cl. 3(b)(i). Also confirm the status of the offline tile cache under the same clause.
3. Avoid C3 (hard caps and commercial restrictions) and D (label clutter, clearest terms conflict).

## Sources

- OneMap maps docs: <https://www.onemap.gov.sg/docs/maps/>; TileJSON <https://www.onemap.gov.sg/maps/json/raster/tilejson/2.2.0/Default.json>
- OneMap Terms of Use: <https://www.onemap.gov.sg/legal/termsofuse.html>
- MapLibre GL JS `coveringZoomLevel` and raster `roundZoom`: `src/geo/projection/covering_tiles.ts`, `src/source/raster_tile_source.ts` (maplibre/maplibre-gl-js `main`)
- OpenFreeMap: <https://openfreemap.org/>; OpenMapTiles language list: `openmaptiles.yaml` (openmaptiles/openmaptiles)
- Protomaps localization: <https://docs.protomaps.com/basemaps/localization>; extracts: <https://docs.protomaps.com/guide/getting-started>
- Cloudflare Workers limits (static assets 25 MiB/file, 20k files free): <https://developers.cloudflare.com/workers/platform/limits/>; R2 pricing: <https://developers.cloudflare.com/r2/pricing/>
- MapTiler pricing: <https://www.maptiler.com/cloud/pricing/>; Stadia pricing: <https://stadiamaps.com/pricing/>
- Berlin extract size reference (84 MB full zoom): Simon Willison, "Serving a custom vector web map using PMTiles and maplibre-gl", <https://til.simonwillison.net/gis/pmtiles>

## 5. Measured max tile zoom and the camera cap (2.0.2-rc.2, 2026-11-28)

**Probe.** One tile per style and level over Toa Payoh (1.3327, 103.8474), plus z20/z21 at two more points (Orchard, Marina Bay), generic `HowToGo/2.0` User-Agent, 30 tile fetches in all. For each level, the tile was compared with the matching quadrant of the level above, upscaled 2× (mean abs pixel difference, and mean horizontal gradient as a sharpness score).

| Style | z18 | z19 | z20 | z21 |
|---|---|---|---|---|
| Default | real (diff 12.7 vs up(z17)) | real, crisp vector render (diff 4.7) | **200, 0 bytes** (empty) | 200, empty |
| Night | real (24.9) | real (9.4) | **200, 0 bytes** | 200, empty |
| Default_HD | real (33.8) | real (13.2) | 200, 1.5–2.8 KB: crisp re-render but **no new geometry, and labels drop back to plain (non-HD) size** (`79D` at ~0.5× the z19 HD label) | 200, empty |
| Night_HD | real (37.9) | real (25.0) | same as Default_HD (diff 2.6–7.4) | 200, empty |

So the deepest real level is **z19 for every style**. HD z20 exists but adds no detail and halves label size (at tileSize 160 labels would be ~0.6× the 2.0.1 size), so it is no use to us. **`ONEMAP_MAXZOOM = 19` stays for both plain and HD.** OneMap's TileJSON also says `maxzoom 19`.

**The cap.** Past z19 MapLibre can only stretch the z19 tile. 2.0.2-rc.1 allowed 2× (`maxZoom = 19 + 1 − log2(512/tileSize)`). rc.2 allows **1.25×**: `cap = 19 − log2(512/tileSize) + log2(1.25)` (`maxCameraZoomFor` in `tiles.ts`, `mapMaxZoom()`/`capZoom()` in `overview.ts`). It is the map `maxZoom` (pinch) for the app and the viewer, and every camera zoom the app sets goes through `capZoom` (follow-me walk/ride, overview fit max, centre-on-me, viewer jump).

| tileSize | cap (camera zoom) | metres across 390 px at the cap | walk follow 17 | ride follow 15 | overview max 16.5 |
|---|---|---|---|---|---|
| 256 (2.0.1 look) | 18.32 (was 19) | 93 m | 233 m, z18 tiles at 1.0× | 931 m | 329 m |
| 176 | 17.78 (was 18.46) | 136 m | 233 m | | |
| **160 (default)** | **17.64** (was 18.32) | **149 m** | **233 m, z19 tiles at 0.8×** | 931 m | 329 m |
| 144 | 17.49 (was 18.17) | 166 m | 233 m | | |

(Metres = 40 075 km × cos 1.33° / (512 × 2^zoom) × 390, at the screen centre; pitch 30° makes the top of the walk view cover more.) The walk follow zoom 17 is below every cap, so the walk view keeps its current framing (~233 m across): it is already as close as useful without stretching z19 beyond 1.0×. Nothing the app sets by itself was clamped; only pinch-zoom loses its last 0.68 level.

**What the "smeared buildings" screenshots actually showed.** At follow zoom 17 the app never ran past OneMap's deepest level (tiles=256 draws z18 at 1.0×; 160 draws z19 at 0.8×). The smears are MapLibre's **placeholder**: while the z18/z19 tiles for the new camera are still in flight, it draws the parent tiles it already has. Those are the z13 (256) / z14 (160) tiles fetched for the map's initial zoom 12, stretched 16–32×. Once loaded (`map.areTilesLoaded()`), both sizes are sharp (`map3-256.png`, `map3-160.png` in the Director's scratchpad). The 4 s after opening 看地图 were not always enough in headless Chromium on SwiftShader: a pitched 160 px view fetches ~70 z19 tiles. Possible follow-ups, not done here: start the map at the follow camera instead of zoom 12, so no z13/z14 placeholder exists to stretch; and pre-warm the step's z19 tiles.
