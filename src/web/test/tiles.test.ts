/** 2.0.2: HD basemap tiles at tileSize ~160 — zoom / tile maths, styles, the gated override, offline corridor levels. */
import { afterEach, describe, expect, it } from 'vitest';
import type { LatLng } from '@howtogo/shared';
import { corridorTiles, corridorTileZooms, ONEMAP_MAXZOOM, ONEMAP_MINZOOM, ONEMAP_TILE_URL, styleForTheme } from '../src/map/onemap';
import { capZoom, MAP_MIN_ZOOM, mapMaxZoom, OVERVIEW_MAX_ZOOM, overviewFit } from '../src/map/overview';
import {
  MAX_TILE_MAGNIFICATION,
  maxCameraZoomFor,
  tileMagnification,
  minCameraZoomFor,
  parseTileSize,
  resolveTileSizeOverride,
  setTileSizeOverride,
  TILE_SIZE_CHOICES,
  TILE_SIZE_DEFAULT,
  tileOverrideAllowed,
  tileScreenSize,
  tileSize,
  tileSizeSettled,
  tileZoomFor,
  viewportTileCount,
  zoomOffset,
} from '../src/map/tiles';
import { baseStyle } from '../src/map/map';
import { fetchFixtureMode } from '../src/state/sample';

const P = (lat: number, lng: number): LatLng => ({ lat, lng });
/** Seletar -> Novena (hotfix-101's long N-S trip). */
const SELETAR_NOVENA = [
  P(1.417, 103.865), P(1.416, 103.866), P(1.405, 103.8655), P(1.392, 103.86), P(1.38, 103.852), P(1.3696, 103.8483),
  P(1.36994, 103.84954), P(1.35092, 103.84825), P(1.3404, 103.8468), P(1.33262, 103.84733), P(1.3204, 103.8436), P(1.3208, 103.845), P(1.32135, 103.8465),
];
/** Toa Payoh -> Bishan bus ride (~3 km), a "typical" short trip. */
const TOA_PAYOH_BISHAN = [P(1.3326, 103.8474), P(1.3365, 103.8490), P(1.3420, 103.8483), P(1.3470, 103.8475), P(1.3509, 103.8483)];

afterEach(() => void resolveTileSizeOverride(null, false, async () => false));

describe('tile maths (MapLibre picks raster level round(zoom + log2(512 / tileSize)))', () => {
  it('default is 160; 2.0.1 equivalence at 256', () => {
    expect(TILE_SIZE_DEFAULT).toBe(160);
    expect(tileSize()).toBe(160);
    expect(zoomOffset(256)).toBe(1);
    expect(zoomOffset(160)).toBeCloseTo(1.678, 3);
    expect(tileZoomFor(15, 256)).toBe(16);
    expect(tileZoomFor(15, 160)).toBe(17); // 16.68
    expect(tileZoomFor(14.3, 160)).toBe(16); // 15.98
  });

  it('a tile is drawn between ~0.71x and ~1.41x of tileSize', () => {
    for (const ts of TILE_SIZE_CHOICES)
      for (let z = 9.5; z <= 17; z += 0.05) {
        const px = tileScreenSize(z, ts);
        expect(px).toBeGreaterThanOrEqual(ts * Math.SQRT1_2 - 1e-6);
        expect(px).toBeLessThanOrEqual(ts * Math.SQRT2 + 1e-6);
      }
  });

  it('min zoom: the 1.0.1 floor 9.5 still draws OneMap z11 at every supported size', () => {
    expect(MAP_MIN_ZOOM).toBe(9.5);
    expect(minCameraZoomFor(ONEMAP_MINZOOM, 256)).toBe(9.5);
    expect(minCameraZoomFor(ONEMAP_MINZOOM, 160)).toBeCloseTo(8.82, 2);
    for (const ts of TILE_SIZE_CHOICES) {
      expect(tileZoomFor(MAP_MIN_ZOOM, ts)).toBeGreaterThanOrEqual(ONEMAP_MINZOOM);
      expect(minCameraZoomFor(ONEMAP_MINZOOM, ts)).toBeLessThanOrEqual(MAP_MIN_ZOOM);
    }
  });

  it('2.0.2-rc.2 cap: z19 (the deepest real OneMap level) is never drawn past 1.25x of its tileSize', () => {
    const caps: Record<number, number> = { 256: 18.32, 176: 17.78, 160: 17.64, 144: 17.49 };
    for (const ts of TILE_SIZE_CHOICES) {
      const cap = mapMaxZoom(ts);
      expect(cap, `ts ${ts}`).toBeCloseTo(caps[ts]!, 2);
      expect(cap).toBeCloseTo(ONEMAP_MAXZOOM - Math.log2(512 / ts) + Math.log2(1.25), 9);
      expect(tileMagnification(cap, ONEMAP_MAXZOOM, ts)).toBeCloseTo(MAX_TILE_MAGNIFICATION, 9);
      expect(tileMagnification(cap + 0.1, ONEMAP_MAXZOOM, ts)).toBeGreaterThan(MAX_TILE_MAGNIFICATION);
      // MapLibre's level at the cap is z19 (no deeper level exists to switch to)
      expect(Math.min(ONEMAP_MAXZOOM, tileZoomFor(cap, ts))).toBe(ONEMAP_MAXZOOM);
      // every zoom the app asks for stays within the cap: overview max 16.5, walk follow 17, ride 15, centre-on-me 16
      for (const z of [OVERVIEW_MAX_ZOOM, 17, 15, 16]) {
        expect(capZoom(z, ts)).toBe(z);
        expect(tileMagnification(z, ONEMAP_MAXZOOM, ts)).toBeLessThanOrEqual(MAX_TILE_MAGNIFICATION);
      }
      expect(capZoom(20, ts)).toBe(cap);
      // below the deepest level nothing is stretched past it
      expect(tileMagnification(14, ONEMAP_MAXZOOM, ts)).toBe(1);
    }
    expect(maxCameraZoomFor(ONEMAP_MAXZOOM, 256, 2)).toBe(19); // the old 2x budget, for reference
  });

  it('the overview frames the same camera (same area) whatever the tileSize', () => {
    const at = (ts: number) => {
      setTileSizeOverride(String(ts), true);
      return overviewFit({ points: SELETAR_NOVENA, width: 380, height: 285 })!;
    };
    const a = at(256);
    for (const ts of [144, 160, 176]) {
      const b = at(ts);
      expect(b.zoom).toBe(a.zoom);
      expect(b.center).toEqual(a.center);
    }
  });
});

describe('styles', () => {
  it('HD light/dark below 256; 256 = the 2.0.1 plain look', () => {
    expect(styleForTheme(false)).toBe('Default_HD');
    expect(styleForTheme(true)).toBe('Night_HD');
    expect(styleForTheme(false, 256)).toBe('Default');
    expect(styleForTheme(true, 256)).toBe('Night');
    expect(ONEMAP_TILE_URL('Night_HD')).toBe('https://www.onemap.gov.sg/maps/tiles/Night_HD/{z}/{x}/{y}.png');
  });
});

describe('?tiles= override (temporary, preview only)', () => {
  it('accepts only 144|160|176|256', () => {
    expect(parseTileSize('144')).toBe(144);
    expect(parseTileSize('256')).toBe(256);
    for (const v of ['128', '512', '', 'abc', null, undefined]) expect(parseTileSize(v)).toBeNull();
  });
  it('ignored unless allowed (dev server or preview Worker in fixtureMode)', () => {
    expect(tileOverrideAllowed(false, false)).toBe(false); // production
    expect(tileOverrideAllowed(true, false)).toBe(true);
    expect(tileOverrideAllowed(false, true)).toBe(true);
    expect(setTileSizeOverride('144', false)).toBe(160);
    expect(setTileSizeOverride('144', true)).toBe(144);
    expect(styleForTheme(false)).toBe('Default_HD');
    expect(setTileSizeOverride('999', true)).toBe(160);
    setTileSizeOverride('256', true);
    expect(styleForTheme(false)).toBe('Default');
  });
});

describe('offline corridor pre-cache follows the tile level', () => {
  it('z15–17 at 256 (2.0.1), z16–18 at 144/160/176', () => {
    expect(corridorTileZooms(256)).toEqual([15, 16, 17]);
    expect(corridorTileZooms(176)).toEqual([16, 17, 18]); // 15.54 → 16, 17.54 → 18
    expect(corridorTileZooms(160)).toEqual([16, 17, 18]);
    expect(corridorTileZooms(144)).toEqual([16, 17, 18]); // 15.83, 17.83
  });
  it('request count stays under the SW cap for the long Seletar -> Novena trip', () => {
    const dense = densify(SELETAR_NOVENA, 40); // ~ a step-geometry vertex every 30 m, every 3rd kept (main.tsx)
    const n256 = corridorTiles(dense, corridorTileZooms(256), 'Default', 10_000).length;
    const n160 = corridorTiles(dense, corridorTileZooms(160), 'Default_HD', 10_000).length;
    report('corridor tiles Seletar->Novena', { 256: n256, 160: n160 });
    expect(n160).toBeLessThanOrEqual(1200); // corridorTiles cap = SW MAX_TRIP_TILES
    expect(n160 / n256).toBeLessThan(2.5);
  });
});

describe('request count of a route overview (report)', () => {
  it('Seletar -> Novena and Toa Payoh -> Bishan in a 390 x 600 map view and a 380 x 285 card', () => {
    const rows: Record<string, Record<number, number>> = {};
    for (const [name, pts] of [['Seletar->Novena', SELETAR_NOVENA], ['ToaPayoh->Bishan', TOA_PAYOH_BISHAN]] as const)
      for (const [w, h] of [[390, 600], [380, 285]] as const) {
        const fit = overviewFit({ points: [...pts], width: w, height: h })!;
        const row: Record<number, number> = {};
        for (const ts of [256, 176, 160, 144]) row[ts] = viewportTileCount(fit.center[1], fit.center[0], fit.zoom, w, h, ts, ONEMAP_MINZOOM, ONEMAP_MAXZOOM);
        rows[`${name} ${w}x${h} z${fit.zoom.toFixed(2)}`] = row;
        expect(row[160]!).toBeGreaterThanOrEqual(row[256]!);
        expect(row[160]!).toBeLessThanOrEqual(row[256]! * 4);
      }
    report('overview viewport tiles', rows);
  });
});

function densify(pts: LatLng[], per: number): LatLng[] {
  const out: LatLng[] = [];
  for (let i = 0; i < pts.length - 1; i++)
    for (let k = 0; k < per; k++) out.push(P(pts[i]!.lat + ((pts[i + 1]!.lat - pts[i]!.lat) * k) / per, pts[i]!.lng + ((pts[i + 1]!.lng - pts[i]!.lng) * k) / per));
  out.push(pts[pts.length - 1]!);
  return out.filter((_, i) => i % 3 === 0);
}

function report(label: string, v: unknown) {
  if ((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.HTG_REPORT) console.log(label, JSON.stringify(v));
}

describe('?tiles= override resolved from /api/health (live and demo/mock mode)', () => {
  // Fake the Worker answer the boot code passes in (fetchFixtureMode against a fake fetch).
  const health = (fixtureMode: boolean) => () =>
    fetchFixtureMode('', async () => new Response(JSON.stringify({ ok: true, fixtureMode }), { status: 200 }));
  const src = () => baseStyle(false).sources.onemap as { tileSize: number; tiles: string[] };

  it('fixtureMode:true + tiles=144 → source tileSize 144 with the Default_HD style', async () => {
    await resolveTileSizeOverride('144', false, health(true));
    expect(await tileSizeSettled()).toBe(144);
    expect(src().tileSize).toBe(144);
    expect(src().tiles[0]).toBe(ONEMAP_TILE_URL('Default_HD'));
  });

  it('fixtureMode:true + tiles=256 → the plain Default style at 256', async () => {
    await resolveTileSizeOverride('256', false, health(true));
    expect(await tileSizeSettled()).toBe(256);
    expect(src().tileSize).toBe(256);
    expect(src().tiles[0]).toBe(ONEMAP_TILE_URL('Default'));
    expect(baseStyle(true).sources.onemap).toMatchObject({ tiles: [ONEMAP_TILE_URL('Night')] });
  });

  it('fixtureMode:false (production) → the default whatever ?tiles= says', async () => {
    for (const v of ['144', '256']) {
      await resolveTileSizeOverride(v, false, health(false));
      expect(await tileSizeSettled()).toBe(TILE_SIZE_DEFAULT);
      expect(src().tileSize).toBe(TILE_SIZE_DEFAULT);
      expect(src().tiles[0]).toBe(ONEMAP_TILE_URL('Default_HD'));
    }
  });

  it('maps created before a late answer wait for it; after the settle timeout the answer is ignored', async () => {
    let answer!: (v: boolean) => void;
    void resolveTileSizeOverride('176', false, () => new Promise<boolean>((r) => (answer = r)));
    const settled = tileSizeSettled(50);
    expect(tileSize()).toBe(TILE_SIZE_DEFAULT);
    expect(await settled).toBe(TILE_SIZE_DEFAULT); // timed out
    answer(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(tileSize()).toBe(TILE_SIZE_DEFAULT);
  });

  it('does not ask /api/health without a valid ?tiles= value or in a dev server', async () => {
    let asked = 0;
    const f = () => (asked++, Promise.resolve(true));
    await resolveTileSizeOverride(null, false, f);
    await resolveTileSizeOverride('999', false, f);
    await resolveTileSizeOverride('144', true, f);
    expect(asked).toBe(0);
    expect(tileSize()).toBe(144);
  });
});
