/**
 * 2.0 integration: re-pointed at the 2.0 map view (H3 看地图); the 1.x H4 card baselines are retired.
 * Hotfix 1.0.1 (owner bug): the H4 route map must show the WHOLE journey on load. With a long N-S itinerary
 * (Seletar -> Novena, ~11 km) every route vertex has to project inside the map card, clear of the OneMap
 * attribution (bottom-left) and the 56 px locate button (bottom-right), which must not overlap each other.
 * Live mode against a stubbed Worker (answered here); fonts and tiles stubbed.
 */
import { expect, test, type Page } from '@playwright/test';
import { buildPlan, type StopSpec } from '../../shared/test/fixtures/builder';
import { hermetic, logOf, onboarded } from './util';

const FIXED = new Date('2026-11-18T10:15:00+08:00');
const S = (name: string, lat: number, lng: number, code?: string): StopSpec => (code ? { name, lat, lng, code } : { name, lat, lng });
const ORIGIN = S('Origin', 1.417, 103.865); // Seletar
const DEST = S('Destination', 1.32135, 103.8465); // Tan Tock Seng Hospital, by Novena
const AMK = S('ANG MO KIO INT', 1.3696, 103.8483, '54009');
const NS = [S('ANG MO KIO MRT STATION', 1.36994, 103.84954, 'NS16'), S('BISHAN MRT STATION', 1.35092, 103.84825, 'NS17'), S('BRADDELL MRT STATION', 1.3404, 103.8468, 'NS18'), S('TOA PAYOH MRT STATION', 1.33262, 103.84733, 'NS19'), S('NOVENA MRT STATION', 1.3204, 103.8436, 'NS20')];
const LONG_TRIP = buildPlan(ORIGIN, DEST, FIXED.getTime(), [
  {
    fare: '1.89',
    legs: [
      { mode: 'WALK', from: ORIGIN, to: S('OPP SELETAR CAMP', 1.416, 103.866, '68009') },
      {
        mode: 'BUS',
        route: '103',
        routeLongName: 'SBST BUS 103',
        agencyName: 'SBS Transit',
        agencyId: '1:SBST',
        waitS: 240,
        stops: [S('OPP SELETAR CAMP', 1.416, 103.866, '68009'), S('SELETAR RD', 1.405, 103.8655, '68001'), S('YIO CHU KANG RD', 1.392, 103.86, '55011'), S('AMK AVE 5', 1.38, 103.852, '54301'), AMK],
      },
      { mode: 'WALK', from: AMK, to: NS[0]!, via: [[1.37, 103.8488]] },
      { mode: 'RAIL', route: 'NS', routeLongName: 'NORTH SOUTH LINE', agencyName: 'SMRT Corporation', agencyId: '1:SMRT', stops: NS, waitS: 120 },
      { mode: 'WALK', from: NS[4]!, to: DEST, via: [[1.3208, 103.845]] },
    ],
  },
]);
const NOVENA = { name: 'Tan Tock Seng Hospital', address: '11 Jalan Tan Tock Seng Singapore 308433', postal: '308433', lat: DEST.lat, lng: DEST.lng };

test.use({ serviceWorkers: 'block', geolocation: { latitude: ORIGIN.lat, longitude: ORIGIN.lng, accuracy: 10 } });

async function toTrip(page: Page, textSize: 'standard' | 'xxlarge', theme: 'light' | 'dark' = 'dark', o: { fixtureMode?: boolean; query?: string } = {}) {
  await page.route('**/api/**', (r) => {
    const u = new URL(r.request().url());
    if (u.pathname === '/api/health') return r.fulfill({ json: { ok: true, fixtureMode: o.fixtureMode ?? false } });
    if (u.pathname === '/api/search') return r.fulfill({ json: { results: [NOVENA] } });
    if (u.pathname === '/api/route') return r.fulfill({ json: LONG_TRIP });
    return r.fulfill({ status: 503, json: { error: { code: 'not_configured', message: 'x' } } });
  });
  await hermetic(page);
  await page.clock.setFixedTime(FIXED);
  await onboarded(page, { lang: 'en', theme, textSize, motion: 'on' });
  await page.goto(`/${o.query ?? ''}`);
  await page.getByTestId('home-type').click();
  await page.getByTestId('search-input').fill('tan tock');
  await page.getByTestId('search-result-0').click();
  await expect(page.getByTestId('route-card')).toBeVisible();
  // 2.0: the full-route map is H3 看地图 → map view (M, overview).
  await page.getByTestId('routes-map').click();
  await expect(page.getByTestId('map-view')).toBeVisible();
  await expect(page.getByTestId('map-recentre')).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => (await logOf(page)).some((l) => l.startsWith('map:fit')), { timeout: 15_000 }).toBe(true);
}

type Box = { left: number; top: number; right: number; bottom: number };
/** Route vertices projected by the live map (container px), the container size and the overlays (container px). */
const measure = (page: Page) =>
  page.evaluate(() => {
    const el = document.querySelector('[data-testid=map]') as HTMLElement & { __howtogoMap: { map: { project(p: [number, number]): { x: number; y: number }; isMoving(): boolean }; points(): [number, number][] } };
    const h = el.__howtogoMap;
    const c = el.getBoundingClientRect();
    const rel = (s: string): Box => {
      const r = document.querySelector(s)!.getBoundingClientRect();
      return { left: r.left - c.left, top: r.top - c.top, right: r.right - c.left, bottom: r.bottom - c.top };
    };
    return {
      settled: !h.map.isMoving(),
      w: c.width,
      h: c.height,
      pts: h.points().map((p) => h.map.project(p)),
      attrib: rel('.mapbox .attribhost .credit'),
      locate: rel('[data-testid=map-recentre]'),
    };
  });
const inside = (x: number, y: number, b: Box) => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
const overlap = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

for (const width of [390, 412])
  for (const textSize of ['standard', 'xxlarge'] as const)
    test(`M map view (from H3) long trip at ${width} px, ${textSize === 'standard' ? 100 : 200} % text: every route vertex inside the map, clear of attribution + locate`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 839 });
      await toTrip(page, textSize);
      await expect.poll(async () => (await measure(page)).settled, { timeout: 15_000 }).toBe(true);
      const m = await measure(page);
      expect(m.pts.length).toBeGreaterThan(10);
      const off = m.pts.filter((p) => !inside(p.x, p.y, { left: 0, top: 0, right: m.w, bottom: m.h }));
      expect(off, `${off.length}/${m.pts.length} vertices outside the ${Math.round(m.w)}x${Math.round(m.h)} map`).toEqual([]);
      const under = m.pts.filter((p) => inside(p.x, p.y, m.attrib) || inside(p.x, p.y, m.locate));
      expect(under, 'vertices under the attribution or the locate button').toEqual([]);
      // Attribution: bottom-left, visible, not covered by the locate button; locate is a 56 px target.
      expect(overlap(m.attrib, m.locate), 'locate button overlaps the attribution').toBe(false);
      expect(m.attrib.bottom).toBeGreaterThan(m.h / 2);
      expect(m.attrib.left).toBeLessThan(m.w / 2);
      expect(m.locate.right - m.locate.left).toBeGreaterThanOrEqual(56);
      expect(m.locate.bottom - m.locate.top).toBeGreaterThanOrEqual(56);
      await expect(page.locator('.mapbox .attribhost .credit')).toContainText('Singapore Land Authority');
      expect(await logOf(page)).toContain('map:fit all');
      // 1.1 C1-A: the compact credit is about 160 x 35 px at every text size (px, does not follow --ts).
      expect(m.attrib.right - m.attrib.left).toBeLessThanOrEqual(200);
      expect(m.attrib.bottom - m.attrib.top).toBeLessThanOrEqual(40);
      expect(m.attrib.left).toBeGreaterThanOrEqual(11);
      expect(m.h - m.attrib.bottom).toBeGreaterThanOrEqual(11);
      expect(await page.locator('.mapbox .attribhost a, .mapbox .attribhost button').count()).toBe(0);

    });

/**
 * 2.0.2 sharper basemap: OneMap *_HD tiles drawn at tileSize 160 (levels round(zoom + 1.68)). The temporary
 * `?tiles=` comparison only works against the preview Worker (fixtureMode true); production ignores it.
 * Tiles are answered with 204 (hermetic): this counts the unique tile URLs MapLibre asks for to open the overview.
 */
function tileRequests(page: Page) {
  const urls = new Set<string>();
  // A listener, not a route: hermetic() (registered later, so tried first) answers every OneMap request with 204.
  page.on('request', (r) => {
    if (r.url().startsWith('https://www.onemap.gov.sg/maps/tiles/')) urls.add(r.url());
  });
  return urls;
}
const parse = (u: string) => {
  const m = /\/maps\/tiles\/(\w+)\/(\d+)\/\d+\/\d+\.png$/.exec(u)!;
  return { style: m[1]!, z: Number(m[2]) };
};
async function settledTiles(page: Page, urls: Set<string>) {
  await expect.poll(async () => (await measure(page)).settled, { timeout: 15_000 }).toBe(true);
  let last = -1;
  await expect.poll(async () => { const n = urls.size; const same = n === last; last = n; return same && n > 0; }, { intervals: [500, 500, 500, 500, 1000], timeout: 15_000 }).toBe(true);
  return [...urls].map(parse);
}

test('2.0.2: the map view draws Night_HD tiles at the 160 px levels; ?tiles= is ignored by the production Worker', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const urls = tileRequests(page);
  await toTrip(page, 'standard', 'dark', { fixtureMode: false, query: '?tiles=256' });
  const tiles = await settledTiles(page, urls);
  const zoom = await page.evaluate(() => (document.querySelector('[data-testid=map]') as unknown as { __howtogoMap: { map: { getZoom(): number } } }).__howtogoMap.map.getZoom());
  expect(new Set(tiles.map((t) => t.style))).toEqual(new Set(['Night_HD']));
  expect(tiles.some((t) => t.z === Math.round(zoom + Math.log2(512 / 160))), `a tile at level round(${zoom.toFixed(2)} + 1.68)`).toBe(true);
  for (const t of tiles) expect(t.z).toBeGreaterThanOrEqual(11), expect(t.z).toBeLessThanOrEqual(19);
  await expect(page.locator('.mapbox .attribhost .credit')).toContainText('Singapore Land Authority');
});

for (const ts of [256, 176, 160, 144])
  test(`2.0.2 preview ?tiles=${ts}: same overview framing, ${ts === 256 ? 'plain Night' : 'Night_HD'} tiles (request count reported)`, async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const urls = tileRequests(page);
    await toTrip(page, 'standard', 'dark', { fixtureMode: true, query: `?tiles=${ts}` });
    const tiles = await settledTiles(page, urls);
    const m = await measure(page);
    const zoom = await page.evaluate(() => (document.querySelector('[data-testid=map]') as unknown as { __howtogoMap: { map: { getZoom(): number } } }).__howtogoMap.map.getZoom());
    expect(new Set(tiles.map((t) => t.style))).toEqual(new Set([ts === 256 ? 'Night' : 'Night_HD']));
    const off = m.pts.filter((p) => !inside(p.x, p.y, { left: 0, top: 0, right: m.w, bottom: m.h }));
    expect(off).toEqual([]);
    const fitLevel = Math.round(zoom + Math.log2(512 / ts));
    const atFit = tiles.filter((t) => t.z === fitLevel).length;
    info.annotations.push({ type: 'tiles', description: `tileSize ${ts}: zoom ${zoom.toFixed(2)}, ${tiles.length} tile requests (${atFit} at z${fitLevel})` });
    console.log(`[tiles] tileSize ${ts}: zoom ${zoom.toFixed(2)}, ${tiles.length} requests total, ${atFit} at overview level z${fitLevel}`);
    expect(atFit).toBeGreaterThan(0);
  });
