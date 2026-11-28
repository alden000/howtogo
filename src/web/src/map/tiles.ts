/**
 * Basemap tile maths. OneMap serves 256 px raster tiles only. 2.0.2-rc.4 (owner decision, "smaller OneMap pictures"):
 * every 256 px tile image is drawn at tileSize 128 CSS px, so one image pixel is ~0.5 CSS px (sharp on ~2.6x phones),
 * and the *_HD styles (labels drawn ~1.65x larger, docs/research/basemap-hidpi.md) win back most of the label size.
 *
 * Camera zoom is in MapLibre's 512 px world units; MapLibre picks raster tiles at round(zoom + log2(512 / tileSize))
 * (`coveringZoomLevel`, raster sources round the zoom), i.e. round(zoom + 2) at 128 px (round(zoom + 1) at 256 px).
 * The same camera shows the same area at any tileSize; only the tile level fetched for it moves.
 */

/** The raster tileSize every map uses (CSS px per 256 px OneMap tile). */
export const TILE_SIZE = 128;
/** MapLibre's world tile size: camera zoom units. */
export const WORLD_TILE = 512;

/** The raster tileSize maps are created with. */
export const tileSize = (): number => TILE_SIZE;

/** log2(512 / tileSize): how many levels deeper than the camera zoom tiles are fetched (256 → 1, 128 → 2). */
export const zoomOffset = (ts: number = TILE_SIZE): number => Math.log2(WORLD_TILE / ts);

/** The OneMap tile level MapLibre requests at camera zoom `z` (before clamping to the source's min/max zoom). */
export const tileZoomFor = (z: number, ts: number = TILE_SIZE): number => Math.round(z + zoomOffset(ts));

/** Lowest camera zoom at which tiles of level `minTileZoom` are still drawn (below it MapLibre draws nothing). */
export const minCameraZoomFor = (minTileZoom: number, ts: number = TILE_SIZE): number => minTileZoom - 0.5 - zoomOffset(ts);

/**
 * 2.0.2-rc.2: how far past its nominal tileSize the deepest real tile level may be stretched. Beyond OneMap's last
 * level MapLibre can only magnify; 2.0.1-rc.1 allowed 2x (the walk map looked soft on 3x phones). 1.25x keeps it
 * within the blur of an ordinary fractional zoom (MapLibre's own rounding already shows tiles at up to 1.41x).
 */
export const MAX_TILE_MAGNIFICATION = 1.25;

/**
 * Highest camera zoom the maps allow: the deepest tile level (`maxTileZoom`) shown at up to MAX_TILE_MAGNIFICATION
 * of its nominal tileSize: maxTileZoom - log2(512 / tileSize) + log2(1.25). OneMap z19 at 128 px: 17.32
 * (18.32 at 256 px; docs/research/basemap-hidpi.md §5).
 */
export const maxCameraZoomFor = (maxTileZoom: number, ts: number = TILE_SIZE, maxMag: number = MAX_TILE_MAGNIFICATION): number =>
  maxTileZoom - zoomOffset(ts) + Math.log2(maxMag);

/**
 * How far camera zoom `z` stretches the deepest tile level past its nominal tileSize (1 = not at all). Only the
 * stretch BEYOND `maxTileZoom` counts: below it MapLibre's ordinary rounding (0.71-1.41x) picks finer levels.
 */
export const tileMagnification = (z: number, maxTileZoom: number, ts: number = TILE_SIZE): number => 2 ** Math.max(0, z + zoomOffset(ts) - maxTileZoom);

/** On-screen CSS px of one tile at camera zoom `z` (between ~0.71x and ~1.41x of tileSize, by rounding). */
export const tileScreenSize = (z: number, ts: number = TILE_SIZE): number => WORLD_TILE * 2 ** (z - tileZoomFor(z, ts));

/** Tile levels to pre-cache for a set of camera zooms (deduplicated, clamped to [min, max]). */
export function tileZoomsFor(cameraZooms: readonly number[], min: number, max: number, ts: number = TILE_SIZE): number[] {
  return [...new Set(cameraZooms.map((z) => Math.min(max, Math.max(min, tileZoomFor(z, ts)))))].sort((a, b) => a - b);
}

/**
 * Number of tiles a north-up `width` x `height` CSS px viewport covers at camera zoom `z` around (`lat`,`lng`)
 * — MapLibre's covering set for an unpitched raster layer (used to report the request cost of a view).
 */
export function viewportTileCount(lat: number, lng: number, z: number, width: number, height: number, ts: number = TILE_SIZE, min = 0, max = 30): number {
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
