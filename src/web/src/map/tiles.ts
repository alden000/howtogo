/**
 * 2.0.2 basemap sharpness (docs/research/basemap-hidpi.md, option A). OneMap only serves 256 px raster
 * tiles, but its `*_HD` styles draw labels ~1.65x larger on the same geometry. Shown at a raster `tileSize`
 * of ~160 CSS px, an HD tile's labels come out about today's size while the map gets ~1.6x the tile pixels
 * per CSS px (sharper on 2-3x phones).
 *
 * Camera zoom stays in MapLibre's 512 px world units, so a camera zoom shows the SAME AREA whatever the
 * tileSize: only the tile level fetched for it changes. MapLibre picks raster tiles at
 * round(zoom + log2(512 / tileSize)) (`coveringZoomLevel`, raster sources round the zoom).
 *
 * The tile size is one constant (TILE_SIZE_DEFAULT). A TEMPORARY comparison override `?tiles=144|160|176|256`
 * exists for the owner's A/B on the preview; see tileOverrideAllowed() for how it is gated.
 */

/** Production tile size (CSS px per 256 px OneMap tile). */
export const TILE_SIZE_DEFAULT = 160;
/** The values the temporary `?tiles=` comparison accepts. 256 = the 2.0.1 look (plain styles, 1:1 tiles). */
export const TILE_SIZE_CHOICES = [144, 160, 176, 256] as const;
/** MapLibre's world tile size: camera zoom units. */
export const WORLD_TILE = 512;

let current: number = TILE_SIZE_DEFAULT;

/** The raster tileSize maps are created with (the default unless the gated preview override is active). */
export const tileSize = (): number => current;

/** `?tiles=` value → a supported size, or null. */
export function parseTileSize(v: string | null | undefined): number | null {
  const n = Number(v);
  return (TILE_SIZE_CHOICES as readonly number[]).includes(n) ? n : null;
}

/**
 * Applies the comparison override. Callers must only pass `allowed = true` where tileOverrideAllowed()
 * holds; anything else (or an unsupported value) leaves / restores the default.
 */
export function setTileSizeOverride(v: string | null | undefined, allowed: boolean): number {
  current = (allowed && parseTileSize(v)) || TILE_SIZE_DEFAULT;
  return current;
}

/**
 * The override is honoured only (a) in a Vite dev server (`import.meta.env.DEV`) or (b) when the Worker reports
 * `fixtureMode: true` on /api/health, i.e. the preview Worker (FIXTURE_MODE=1). Production answers
 * `fixtureMode: false`, so `?tiles=` is ignored there even though preview and production share one build.
 * `?sample=1` / mock mode do NOT unlock it (anyone can type those on production).
 */
export function tileOverrideAllowed(dev: boolean, workerFixtureMode: boolean): boolean {
  return dev || workerFixtureMode;
}

let pending: Promise<void> | null = null;
let frozen = false;

/**
 * Resolves the `?tiles=` override for this page load. Without a valid value, or in a dev server, it is settled at
 * once. Otherwise it asks `fixtureMode()` (the Worker's /api/health, in live AND demo/mock mode) and applies the
 * override when the answer is true; maps wait for that answer through tileSizeSettled(). An answer arriving after
 * a map was created (settle timed out) is ignored, so a map never changes tile size under its own zoom limits.
 */
export function resolveTileSizeOverride(v: string | null | undefined, dev: boolean, fixtureMode: () => Promise<boolean>): Promise<void> {
  frozen = false;
  pending = null;
  setTileSizeOverride(v, tileOverrideAllowed(dev, false));
  if (dev || !parseTileSize(v)) return Promise.resolve();
  const p = fixtureMode()
    .catch(() => false)
    .then((fixture) => {
      if (!frozen) setTileSizeOverride(v, tileOverrideAllowed(dev, fixture));
    });
  pending = p;
  return p;
}

/** Map creation awaits this before reading tileSize(): the pending override answer, at most `timeoutMs`. */
export async function tileSizeSettled(timeoutMs = 2500): Promise<number> {
  if (pending) {
    let t: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([pending, new Promise<void>((r) => (t = setTimeout(r, timeoutMs)))]);
    clearTimeout(t);
    frozen = true;
  }
  return current;
}

/** log2(512 / tileSize): how many levels deeper than the camera zoom tiles are fetched (256 → 1, 160 → 1.68). */
export const zoomOffset = (ts: number = current): number => Math.log2(WORLD_TILE / ts);

/** The OneMap tile level MapLibre requests at camera zoom `z` (before clamping to the source's min/max zoom). */
export const tileZoomFor = (z: number, ts: number = current): number => Math.round(z + zoomOffset(ts));

/** Lowest camera zoom at which tiles of level `minTileZoom` are still drawn (below it MapLibre draws nothing). */
export const minCameraZoomFor = (minTileZoom: number, ts: number = current): number => minTileZoom - 0.5 - zoomOffset(ts);

/**
 * 2.0.2-rc.2: how far past its nominal tileSize the deepest real tile level may be stretched. Beyond OneMap's last
 * level MapLibre can only magnify; 2.0.1-rc.1 allowed 2x (the walk map looked soft on 3x phones). 1.25x keeps it
 * within the blur of an ordinary fractional zoom (MapLibre's own rounding already shows tiles at up to 1.41x).
 */
export const MAX_TILE_MAGNIFICATION = 1.25;

/**
 * Highest camera zoom the maps allow: the deepest tile level (`maxTileZoom`) shown at up to MAX_TILE_MAGNIFICATION
 * of its nominal tileSize: maxTileZoom - log2(512 / tileSize) + log2(1.25). OneMap z19: 18.32 at 256 px,
 * 17.78 at 176, 17.64 at 160, 17.49 at 144 (docs/research/basemap-hidpi.md §5).
 */
export const maxCameraZoomFor = (maxTileZoom: number, ts: number = current, maxMag: number = MAX_TILE_MAGNIFICATION): number =>
  maxTileZoom - zoomOffset(ts) + Math.log2(maxMag);

/**
 * How far camera zoom `z` stretches the deepest tile level past its nominal tileSize (1 = not at all). Only the
 * stretch BEYOND `maxTileZoom` counts: below it MapLibre's ordinary rounding (0.71-1.41x) picks finer levels.
 */
export const tileMagnification = (z: number, maxTileZoom: number, ts: number = current): number => 2 ** Math.max(0, z + zoomOffset(ts) - maxTileZoom);

/** On-screen CSS px of one tile at camera zoom `z` (between ~0.71x and ~1.41x of tileSize, by rounding). */
export const tileScreenSize = (z: number, ts: number = current): number => WORLD_TILE * 2 ** (z - tileZoomFor(z, ts));

/** Tile levels to pre-cache for a set of camera zooms (deduplicated, clamped to [min, max]). */
export function tileZoomsFor(cameraZooms: readonly number[], min: number, max: number, ts: number = current): number[] {
  return [...new Set(cameraZooms.map((z) => Math.min(max, Math.max(min, tileZoomFor(z, ts)))))].sort((a, b) => a - b);
}

/**
 * Number of tiles a north-up `width` x `height` CSS px viewport covers at camera zoom `z` around (`lat`,`lng`)
 * — MapLibre's covering set for an unpitched raster layer (used to report the request cost of a view).
 */
export function viewportTileCount(lat: number, lng: number, z: number, width: number, height: number, ts: number = current, min = 0, max = 30): number {
  const tz = Math.min(max, Math.max(min, tileZoomFor(z, ts)));
  const worldPx = WORLD_TILE * 2 ** z; // CSS px of the whole world at camera zoom z
  const n = 2 ** tz;
  const cx = ((lng + 180) / 360) * n;
  const s = Math.sin((lat * Math.PI) / 180);
  const cy = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n;
  const hw = (width / 2 / worldPx) * n;
  const hh = (height / 2 / worldPx) * n;
  const xs = Math.floor(cx + hw) - Math.floor(cx - hw) + 1;
  const ys = Math.floor(cy + hh) - Math.floor(cy - hh) + 1;
  return xs * ys;
}
