/** OneMap raster basemap constants (verified 2026-11-17 against OneMap TileJSON + docs). */
import { tileZoomsFor } from './tiles';

/** 2.0.2-rc.4: the *_HD styles draw labels ~1.65x larger on the same 256 px tiles (docs/research/basemap-hidpi.md). */
export type OneMapStyle = 'Default' | 'Night' | 'Grey' | 'Default_HD' | 'Night_HD';

export const ONEMAP_TILE_URL = (style: OneMapStyle) => `https://www.onemap.gov.sg/maps/tiles/${style}/{z}/{x}/{y}.png`;
/** From https://www.onemap.gov.sg/maps/json/raster/tilejson/2.2.0/Default.json */
export const ONEMAP_BOUNDS: [number, number, number, number] = [103.502, 1.16, 104.11475, 1.56073];
export const ONEMAP_MINZOOM = 11;
export const ONEMAP_MAXZOOM = 19;
export const SG_CENTER: [number, number] = [103.8198, 1.3521];

/** The official OneMap logo (checked live: 200 image/png). The linked credit lives on About (L2). */
export const ONEMAP_LOGO_URL = 'https://www.onemap.gov.sg/web-assets/images/logo/om_logo.png';
/** C1-A credit text (English in both languages: it is the legal line). */
export const ONEMAP_CREDIT_LINES = ['OneMap © contributors', 'Singapore Land Authority'] as const;

/**
 * 1.1 C1-A (STYLE-GUIDE 6g.1): the compact, always-visible OneMap credit on every map card. OneMap's terms
 * require the logo and the attribution and forbid obscuring the copyright notice, so it is never collapsed.
 * Plain text, no links (a tiny link is an accidental tap while panning); not focusable; outside the
 * aria-hidden map node, read once as "OneMap © contributors, Singapore Land Authority".
 */
export function createOneMapCredit(doc: Document = document): HTMLParagraphElement {
  const p = doc.createElement('p');
  p.className = 'credit';
  p.lang = 'en';
  p.setAttribute('data-testid', 'map-credit');
  const img = doc.createElement('img');
  img.src = ONEMAP_LOGO_URL;
  img.alt = '';
  img.width = 20;
  img.height = 20;
  const txt = doc.createElement('span');
  const l1 = doc.createElement('span');
  l1.textContent = ONEMAP_CREDIT_LINES[0];
  const sep = doc.createElement('span');
  sep.className = 'sr';
  sep.textContent = ', ';
  const l2 = doc.createElement('span');
  l2.textContent = ONEMAP_CREDIT_LINES[1];
  txt.append(l1, sep, l2);
  p.append(img, txt);
  return p;
}

/**
 * 2.0.2-rc.4: light Default_HD / dark Night_HD, drawn at tileSize 128 (tiles.ts). Their labels are drawn ~1.65x
 * larger, so at half size they read ~0.83x the 2.0.1 plain-at-256 labels, with 2x the pixel density.
 */
export const styleForTheme = (dark: boolean): OneMapStyle => (dark ? 'Night_HD' : 'Default_HD');

/** Camera zooms an offline trip is shown at: overview/street 14–16 (ride follow 15; walk follow 17 draws z19, not cached). */
export const CORRIDOR_CAMERA_ZOOMS = [14, 15, 16] as const;
/** Tile levels the offline corridor pre-cache fetches: z16–18 at 128 px (2.0.1 at 256 px: z15–17). */
export const corridorTileZooms = (): number[] => tileZoomsFor(CORRIDOR_CAMERA_ZOOMS, ONEMAP_MINZOOM, ONEMAP_MAXZOOM);
/** Most corridor tiles one trip keeps (= the SW trip cache MAX_TRIP_TILES): one level deeper is ~2x tiles along a line. */
export const CORRIDOR_MAX_TILES = 1200;

/** Slippy-map tile index for a coordinate (used to pre-cache corridor tiles for offline trips). */
export function tileXY(lat: number, lng: number, z: number): { x: number; y: number } {
  const n = 2 ** z;
  const x = Math.floor(((lng + 180) / 360) * n);
  const r = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  return { x, y };
}

/** Tile URLs covering a polyline (plus a 1-tile margin) at the given zooms. */
export function corridorTiles(points: { lat: number; lng: number }[], zooms: number[], style: OneMapStyle, max = CORRIDOR_MAX_TILES): string[] {
  const out = new Set<string>();
  for (const z of zooms) {
    for (const p of points) {
      const { x, y } = tileXY(p.lat, p.lng, z);
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++) {
          out.add(ONEMAP_TILE_URL(style).replace('{z}', String(z)).replace('{x}', String(x + dx)).replace('{y}', String(y + dy)));
          if (out.size >= max) return [...out];
        }
    }
  }
  return [...out];
}

/** Points along a polyline at most `stepM` apart (walk-leg pre-cache: z19 tiles are ~76 m wide). */
export function densify(points: { lat: number; lng: number }[], stepM = 40): { lat: number; lng: number }[] {
  const out: { lat: number; lng: number }[] = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!;
    out.push(a);
    const b = points[i + 1];
    if (!b) break;
    const dy = (b.lat - a.lat) * 111_320;
    const dx = (b.lng - a.lng) * 111_320 * Math.cos((a.lat * Math.PI) / 180);
    const n = Math.floor(Math.hypot(dx, dy) / stepM);
    for (let k = 1; k <= n; k++) out.push({ lat: a.lat + ((b.lat - a.lat) * k) / (n + 1), lng: a.lng + ((b.lng - a.lng) * k) / (n + 1) });
  }
  return out;
}

/** 2.0.6: the mini map's tile level on walk legs (camera ~17.25 at 128 px → OneMap's deepest, z19). */
export const MINI_TILE_ZOOMS = [19] as const;
/** Extra tiles allowed for the walk legs, on top of the corridor. */
export const MINI_MAX_TILES = 600;

/**
 * The trip's offline pre-cache: the route corridor (z16–18, every 3rd point, 2.0.2-rc.4) plus, since 2.0.6, z19 along
 * the WALK legs (densified to 40 m) for the mini map.
 */
export function tripTiles(steps: { mode: string; geometry: { lat: number; lng: number }[] }[], style: OneMapStyle): string[] {
  const pts = steps.flatMap((st) => st.geometry).filter((_, i) => i % 3 === 0);
  const corridor = corridorTiles(pts, corridorTileZooms(), style);
  const walk = steps.filter((st) => st.mode === 'walk').flatMap((st) => densify(st.geometry));
  const mini = corridorTiles(walk, [...MINI_TILE_ZOOMS], style, MINI_MAX_TILES);
  return [...new Set([...corridor, ...mini])];
}
