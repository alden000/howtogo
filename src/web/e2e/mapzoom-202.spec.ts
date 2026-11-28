/**
 * 2.0.2-rc.2 sharper map: the camera never zooms past OneMap's deepest real tile level (z19) by more than 1.25x
 * (docs/research/basemap-hidpi.md §5). cap = 19 - log2(512 / tileSize) + log2(1.25) (rc.4: 17.32 at the 128 px tiles; 18.32 at 256).
 * Tile requests never go past z19 (OneMap answers z20 with 0 bytes): the source maxzoom 19 makes MapLibre overzoom it.
 * Checked on the walk follow-me map (guidance → 看地图), the route overview (H3 → 看地图) and pinch-zoom (map maxZoom).
 * Demo platform + mock API; OneMap tiles stubbed (hermetic).
 */
import { expect, test, type Page } from '@playwright/test';
import { hermetic, onboarded } from './util';
import { stableGuidance } from './stable';

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });

const TTSH = { name: 'Tan Tock Seng Hospital', zh: '陈笃生医院', address: '11 Jalan Tan Tock Seng Singapore 308433', postal: '308433', lat: 1.32135, lng: 103.8465 };

async function toRoutes(page: Page) {
  await hermetic(page);
  await stableGuidance(page, {});
  await onboarded(page, { lang: 'zh', textSize: 'standard', motion: 'off', theme: 'light' });
  await page.addInitScript((to) => {
    if (!sessionStorage.getItem('howtogo.plan')) sessionStorage.setItem('howtogo.plan', JSON.stringify({ from: null, to, options: [], selected: 0 }));
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: () => Promise.resolve({ release: () => Promise.resolve(), addEventListener() {} }) } });
  }, TTSH);
  await page.goto('/routes?demo=1&demoMs=100000');
  await page.waitForFunction(() => '__howtogo' in window);
  await expect(page.getByTestId('route-card')).toBeVisible({ timeout: 15_000 });
}

/** The live map's camera zoom, its maxZoom and the 1.25x cap for its source tileSize; then tries to pinch past it. */
async function camera(page: Page) {
  await page.waitForFunction(() => (window as unknown as { __howtogoLog: string[] }).__howtogoLog.some((l) => l.startsWith('map:ready')));
  return page.evaluate(async () => {
    const host = (document.querySelector('[data-testid=map-view] [data-testid=map]') ?? document.querySelector('[data-testid=map-view] .maplibregl-map')!) as HTMLElement & { __howtogoMap?: any };
    const map = (host.__howtogoMap ?? (host.parentElement as any).__howtogoMap).map;
    await new Promise((r) => setTimeout(r, 500));
    const ts: number = map.getSource('onemap').tileSize;
    const cap = 19 - Math.log2(512 / ts) + Math.log2(1.25);
    const zoom: number = map.getZoom();
    const maxZoom: number = map.getMaxZoom();
    map.jumpTo({ zoom: 22 }); // what a long pinch-out would ask for
    await new Promise((r) => setTimeout(r, 800));
    return { ts, cap, zoom, maxZoom, pinched: map.getZoom() as number, srcMax: map.getSource('onemap').maxzoom as number };
  });
}

test('walk follow-me map (guidance → 看地图): camera zoom 17, within the cap; pinch stops at the cap; no z20 request', async ({ page }) => {
  const levels = new Set<number>();
  page.on('request', (r) => {
    const m = /^https:\/\/www\.onemap\.gov\.sg\/maps\/tiles\/\w+\/(\d+)\//.exec(r.url());
    if (m) levels.add(Number(m[1]));
  });
  await toRoutes(page);
  await page.getByTestId('go-this-way').click();
  await expect(page.getByTestId('stepcard')).toBeVisible();
  await page.evaluate(() => (window as any).__howtogo.platform.fake.step());
  await page.getByTestId('show-map').click();
  await expect(page.getByTestId('map-view')).toBeVisible();
  const c = await camera(page);
  expect(c.ts, JSON.stringify(c)).toBe(128);
  expect(c.cap).toBeCloseTo(17.32, 2);
  expect(c.zoom, JSON.stringify(c)).toBeCloseTo(17, 5); // under the 17.32 cap: ~233 m across 390 px, z19 tiles at 1.0x
  expect(c.zoom).toBeLessThanOrEqual(c.cap + 1e-9);
  expect(c.maxZoom).toBeLessThanOrEqual(c.cap + 1e-9);
  expect(c.pinched).toBeLessThanOrEqual(c.cap + 1e-9);
  // never a z20 request (0-byte tiles would blank the deepest zoom): the source stops at 19, the camera overzooms it
  expect(c.srcMax).toBe(19);
  expect(Math.max(...levels), JSON.stringify([...levels])).toBe(19);
});

test('route overview (H3 → 看地图): fitted zoom within the cap; pinch stops at the cap', async ({ page }) => {
  await toRoutes(page);
  await page.getByTestId('routes-map').click();
  await expect(page.getByTestId('map-view')).toBeVisible();
  const c = await camera(page);
  expect(c.zoom, JSON.stringify(c)).toBeLessThanOrEqual(c.cap + 1e-9);
  expect(c.maxZoom).toBeLessThanOrEqual(c.cap + 1e-9);
  expect(c.pinched).toBeLessThanOrEqual(c.cap + 1e-9);
});
