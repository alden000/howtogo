/**
 * 2.0.2-rc.4 basemap: OneMap Default_HD / Night_HD drawn at tileSize 128 (owner: "smaller OneMap pictures"; one tile
 * image px = 0.5 CSS px), the 1.25x zoom cap (17.32), tile requests never past z19,
 * the removed `?tiles=` comparison, and the initial camera every map is created at (no zoom-12 start).
 */
import bootSrc from '../src/main.tsx?raw';
import swSrc from '../src/sw/sw.ts?raw';
import viewerSrc from '../src/viewer/main.ts?raw';
import sampleSrc from '../src/state/sample.ts?raw';
import mapSrc from '../src/map/map.ts?raw';
import viewerMapSrc from '../src/viewer/viewerMap.ts?raw';
import { describe, expect, it } from 'vitest';
import type { LatLng, Step } from '@howtogo/shared';
import { CORRIDOR_MAX_TILES, corridorTileZooms, corridorTiles, ONEMAP_MAXZOOM, ONEMAP_MINZOOM, ONEMAP_TILE_URL, SG_CENTER, styleForTheme } from '../src/map/onemap';
import { capZoom, MAP_MIN_ZOOM, mapMaxZoom, OVERVIEW_MAX_ZOOM, overviewFit } from '../src/map/overview';
import * as tiles from '../src/map/tiles';
import { MAX_TILE_MAGNIFICATION, maxCameraZoomFor, minCameraZoomFor, TILE_SIZE, tileMagnification, tileScreenSize, tileSize, tileZoomFor, zoomOffset } from '../src/map/tiles';
import { baseStyle, initialCameraFor } from '../src/map/map';
import { followCamera } from '../src/map/follow';

const P = (lat: number, lng: number): LatLng => ({ lat, lng });
/** Seletar -> Novena (hotfix-101's long N-S trip). */
const SELETAR_NOVENA = [
  P(1.417, 103.865), P(1.416, 103.866), P(1.405, 103.8655), P(1.392, 103.86), P(1.38, 103.852), P(1.3696, 103.8483),
  P(1.36994, 103.84954), P(1.35092, 103.84825), P(1.3404, 103.8468), P(1.33262, 103.84733), P(1.3204, 103.8436), P(1.3208, 103.845), P(1.32135, 103.8465),
];
const src = (dark = false) => baseStyle(dark).sources.onemap as { tileSize: number; tiles: string[]; minzoom: number; maxzoom: number };

describe('tile maths at 128 (MapLibre picks raster level round(zoom + 2))', () => {
  it('tileSize is 128, two levels deeper than the camera zoom (one deeper than 2.0.1)', () => {
    expect(TILE_SIZE).toBe(128);
    expect(tileSize()).toBe(128);
    expect(zoomOffset()).toBe(2);
    expect(tileZoomFor(15)).toBe(17);
    expect(tileZoomFor(17)).toBe(19); // the walk follow camera draws z19, OneMap's deepest real level
    expect(tileZoomFor(16.4)).toBe(18);
    for (const z of [12, 15, 16.5, 17]) expect(tileZoomFor(z, 128)).toBe(tileZoomFor(z, 256) + 1);
  });

  it('a 256 px tile image is drawn between ~0.71x and ~1.41x of 128 CSS px (~0.5 CSS px per image px at integer zoom)', () => {
    for (let z = 9.5; z <= 17; z += 0.05) {
      const px = tileScreenSize(z);
      expect(px).toBeGreaterThanOrEqual(128 * Math.SQRT1_2 - 1e-6);
      expect(px).toBeLessThanOrEqual(128 * Math.SQRT2 + 1e-6);
    }
    expect(tileScreenSize(17) / 256).toBe(0.5);
  });

  it('min zoom: the 1.0.1 floor 9.5 still draws OneMap z11 or finer', () => {
    expect(MAP_MIN_ZOOM).toBe(9.5);
    expect(minCameraZoomFor(ONEMAP_MINZOOM, 256)).toBe(9.5);
    expect(minCameraZoomFor(ONEMAP_MINZOOM)).toBe(8.5);
    expect(tileZoomFor(MAP_MIN_ZOOM)).toBeGreaterThanOrEqual(ONEMAP_MINZOOM);
  });

  it('zoom cap: z19 (the deepest real OneMap level) is never drawn past 1.25x — 17.32', () => {
    const cap = mapMaxZoom();
    expect(cap).toBeCloseTo(17.32, 2);
    expect(cap).toBeCloseTo(ONEMAP_MAXZOOM - 2 + Math.log2(1.25), 9);
    expect(mapMaxZoom(256)).toBeCloseTo(18.32, 2); // rc.3, for reference
    expect(tileMagnification(cap, ONEMAP_MAXZOOM)).toBeCloseTo(MAX_TILE_MAGNIFICATION, 9);
    expect(tileMagnification(cap + 0.1, ONEMAP_MAXZOOM)).toBeGreaterThan(MAX_TILE_MAGNIFICATION);
    expect(Math.min(ONEMAP_MAXZOOM, tileZoomFor(cap))).toBe(ONEMAP_MAXZOOM);
    // every zoom the app asks for stays as asked: overview max 16.5, walk follow 17, ride 15, centre-on-me / viewer 16
    for (const z of [OVERVIEW_MAX_ZOOM, 17, 15, 16]) {
      expect(capZoom(z)).toBe(z);
      expect(tileMagnification(z, ONEMAP_MAXZOOM)).toBe(1);
    }
    expect(capZoom(20)).toBe(cap);
    expect(maxCameraZoomFor(ONEMAP_MAXZOOM, 256, 2)).toBe(19); // the old 2x budget, for reference
  });

  it('never requests z20 (OneMap answers it with 0 bytes): the source stops at z19 and the camera overzooms that', () => {
    expect(src(false).maxzoom).toBe(19);
    expect(src(true).maxzoom).toBe(19);
    expect(viewerMapSrc).toMatch(/maxzoom: ONEMAP_MAXZOOM/);
    // at the cap MapLibre would pick round(17.32 + 2) = 19; even a pinch past it is clamped by the source maxzoom
    expect(Math.min(ONEMAP_MAXZOOM, tileZoomFor(mapMaxZoom() + 1))).toBe(19);
  });
});

describe('basemap style: Default_HD / Night_HD at 128', () => {
  it('light Default_HD, dark Night_HD, half-size tiles, z11–19', () => {
    expect(styleForTheme(false)).toBe('Default_HD');
    expect(styleForTheme(true)).toBe('Night_HD');
    expect(src(false)).toMatchObject({ tileSize: 128, tiles: [ONEMAP_TILE_URL('Default_HD')], minzoom: 11, maxzoom: 19 });
    expect(src(true)).toMatchObject({ tileSize: 128, tiles: [ONEMAP_TILE_URL('Night_HD')] });
  });

  it('offline corridor pre-cache: camera z14–16 → HD tiles z16–18 (2.0.1: z15–17), cap 1200 (+600 walk z19 since 2.0.6), SW LRU 2400', () => {
    expect(corridorTileZooms()).toEqual([16, 17, 18]);
    expect(bootSrc).toContain('tripTiles(tr.guidance.steps,'); // 2.0.6: corridor z16–18 + z19 on walk legs (minimap-206.test)
    expect(swSrc).toMatch(/MAX_TILES = 2400;/);
    expect(swSrc).toMatch(/MAX_TRIP_TILES = 1800;/); // 2.0.6: + 600 for the mini map's walk legs
    expect(CORRIDOR_MAX_TILES).toBe(1200);
    const all = corridorTiles(SELETAR_NOVENA, corridorTileZooms(), 'Default_HD', 100_000);
    const was = corridorTiles(SELETAR_NOVENA, [15, 16, 17], 'Default', 100_000);
    if ((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.HTG_REPORT) console.log(`[corridor] Seletar→Novena: 2.0.1 ${was.length} tiles (z15–17), rc.4 ${all.length} tiles (z16–18)`);
    expect(all.length).toBeGreaterThan(was.length);
    expect(all.length).toBeLessThanOrEqual(CORRIDOR_MAX_TILES);
    expect(all.every((u) => u.includes('/Default_HD/'))).toBe(true);
  });
});

describe('the temporary ?tiles= comparison is gone', () => {
  it('no override API in tiles.ts', () => {
    for (const k of ['parseTileSize', 'setTileSizeOverride', 'tileOverrideAllowed', 'resolveTileSizeOverride', 'tileSizeSettled', 'TILE_SIZE_CHOICES', 'TILE_SIZE_DEFAULT'])
      expect(k in tiles, k).toBe(false);
  });

  it('no boot / viewer / health plumbing reads ?tiles= any more', () => {
    for (const [f, code] of Object.entries({ bootSrc, viewerSrc, sampleSrc, mapSrc, viewerMapSrc })) {
      expect(code, f).not.toMatch(/mode\.tiles|get\('tiles'\)|tileSizeSettled|setTileSizeOverride|fetchFixtureMode/);
    }
  });

  it('a ?tiles= in the address changes nothing: the source stays 128 / Default_HD', () => {
    const was = globalThis.location?.href;
    history.replaceState(null, '', '/?tiles=256');
    expect(src(false)).toMatchObject({ tileSize: 128, tiles: [ONEMAP_TILE_URL('Default_HD')] });
    if (was) history.replaceState(null, '', was);
  });
});

describe('2.0.2 maps are created at their target camera (no zoom-12 start)', () => {
  const steps = [{ start: SELETAR_NOVENA[0]!, end: SELETAR_NOVENA.at(-1)!, geometry: SELETAR_NOVENA }] as unknown as Step[];

  it('follow-me / 我在哪: centred on the point at the asked zoom, with the band padding', () => {
    const c = initialCameraFor({ at: P(1.3326, 103.8474), zoom: 17, padding: { top: 180, bottom: 96 } }, 390, 844);
    expect(c).toEqual({ center: [103.8474, 1.3326], zoom: 17, padding: { top: 180, bottom: 96, left: 0, right: 0 } });
    expect(initialCameraFor({ at: P(1.3, 103.8), zoom: 16 }, 390, 844)).toEqual({ center: [103.8, 1.3], zoom: 16 });
    expect(initialCameraFor({ at: P(1.3, 103.8), zoom: 21 }, 390, 844).zoom).toBe(mapMaxZoom()); // capped
  });

  it('route overview: the same camera the overview fit lands on', () => {
    const c = initialCameraFor({ fit: steps }, 390, 600, { top: 120 });
    const fit = overviewFit({ points: [SELETAR_NOVENA[0]!, ...SELETAR_NOVENA, SELETAR_NOVENA.at(-1)!], width: 390, height: 600, overlays: { top: 120 } })!;
    expect(c).toEqual({ center: fit.center, zoom: fit.zoom });
    expect(c.center).not.toEqual(SG_CENTER); // the route's own framing (an 11 km trip fits at ~11.6)
  });

  it('no size yet or no target: a plain map of Singapore at zoom 12', () => {
    expect(initialCameraFor({ fit: steps }, 0, 0)).toEqual({ center: SG_CENTER, zoom: 12 });
    expect(initialCameraFor(undefined, 390, 844)).toEqual({ center: SG_CENTER, zoom: 12 });
  });

  it('follow camera is north-up and flat whatever the heading', () => {
    expect(followCamera(P(1.3, 103.8), 17)).toEqual({ center: [103.8, 1.3], bearing: 0, pitch: 0, zoom: 17 });
  });
});
