/**
 * 2.0.1 map view (看地图) owner bugs: the header read only "去" (no destination), and neither the route line nor
 * her position was visible. Demo platform + mock API (no network); OneMap tiles are stubbed (hermetic).
 * Every entry is checked: H3 → 看地图 (overview), guidance → 看地图 (follow-me), 我在哪 → 看地图 with and without a trip.
 * The demo GPS is slowed (demoMs) so each test sends the first fix itself (`firstFix`).
 */
import { expect, test, type Page } from '@playwright/test';
import { hermetic, onboarded } from './util';
import { stableGuidance } from './stable';

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });

const TTSH = { name: 'Tan Tock Seng Hospital', zh: '陈笃生医院', address: '11 Jalan Tan Tock Seng Singapore 308433', postal: '308433', lat: 1.32135, lng: 103.8465 };

/** The demo platform's next scripted GPS fix (Toa Payoh → TTSH). */
const firstFix = (page: Page) => page.evaluate(() => (window as any).__howtogo.platform.fake.step());

async function toRoutes(page: Page, lang: 'zh' | 'en' = 'zh') {
  await hermetic(page);
  await stableGuidance(page, {});
  await onboarded(page, { lang, textSize: 'standard', motion: 'off', theme: 'light' });
  await page.addInitScript((to) => {
    if (!sessionStorage.getItem('howtogo.plan')) sessionStorage.setItem('howtogo.plan', JSON.stringify({ from: null, to, options: [], selected: 0 }));
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: () => Promise.resolve({ release: () => Promise.resolve(), addEventListener() {} }) } });
  }, TTSH);
  await page.goto('/routes?demo=1&demoMs=100000');
  await page.waitForFunction(() => '__howtogo' in window);
  await expect(page.getByTestId('route-card')).toBeVisible({ timeout: 15_000 });
}

/** What the live map in the M view draws: route features (by layer), marks, puck, and whether the route is in view. */
async function drawn(page: Page) {
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid=map-view] [data-testid=map], [data-testid=map-view] .maplibregl-map') as (HTMLElement & { __howtogoMap?: unknown }) | null;
    return !!el && !!(el.__howtogoMap ?? (el.parentElement as HTMLElement & { __howtogoMap?: unknown })?.__howtogoMap);
  });
  await page.waitForFunction(() => (window as unknown as { __howtogoLog: string[] }).__howtogoLog.some((l) => l.startsWith('map:ready')));
  return page.evaluate(async () => {
    const host = (document.querySelector('[data-testid=map-view] [data-testid=map]') ?? document.querySelector('[data-testid=map-view] .maplibregl-map')!) as HTMLElement & { __howtogoMap?: any };
    const hook = host.__howtogoMap ?? (host.parentElement as any).__howtogoMap;
    const map = hook.map;
    await new Promise((r) => (map.loaded() ? r(null) : map.once('idle', r)));
    await new Promise((r) => setTimeout(r, 300));
    const data = (id: string) => (map.getSource(id)?.serialize?.().data ?? { features: [] }) as { features: { properties: Record<string, unknown> }[] };
    const route = data('route').features;
    const marks = data('marks').features;
    const puck = data('puck').features;
    const band = document.querySelector('[data-testid=map-view] .b-mapband')!.getBoundingClientRect();
    const canvas = map.getCanvas().getBoundingClientRect();
    const pts: [number, number][] = hook.points();
    const inView = pts.filter(([lng, lat]) => {
      const p = map.project([lng, lat]);
      const x = canvas.left + p.x;
      const y = canvas.top + p.y;
      return x >= 0 && x <= innerWidth && y >= band.bottom && y <= innerHeight;
    }).length;
    return {
      route: route.length,
      walk: route.filter((f) => f.properties.mode === 'walk').length,
      transit: route.filter((f) => f.properties.mode !== 'walk').length,
      dest: marks.filter((f) => f.properties.kind === 'dest').length,
      puck: puck.filter((f) => f.properties.kind === 'dot').length,
      points: pts.length,
      inView,
      layers: ['route-walk', 'route-transit', 'mark-dest', 'puck-dot'].filter((l) => map.getLayer(l) && map.getLayoutProperty(l, 'visibility') !== 'none'),
    };
  });
}

test('H3 → 看地图: header "去 陈笃生医院", route line + destination + her position, fitted below the band', async ({ page }) => {
  await toRoutes(page);
  await page.getByTestId('routes-map').click();
  await expect(page.getByTestId('map-view')).toBeVisible();
  await expect(page.getByTestId('map-dest')).toHaveText('去 陈笃生医院');
  const d = await drawn(page);
  expect(d.route, JSON.stringify(d)).toBeGreaterThan(0);
  expect(d.transit, JSON.stringify(d)).toBeGreaterThan(0);
  expect(d.dest, JSON.stringify(d)).toBe(1);
  expect(d.puck, JSON.stringify(d)).toBe(1);
  expect(d.layers).toEqual(['route-walk', 'route-transit', 'mark-dest', 'puck-dot']);
  expect(d.inView, JSON.stringify(d)).toBe(d.points); // the whole route is in view, none of it under the header band
  await expect(page.getByTestId('map-credit').first()).toBeVisible();
});

test('guidance → 看地图: header names the destination, route + puck drawn', async ({ page }) => {
  await toRoutes(page);
  await page.getByTestId('go-this-way').click();
  await expect(page.getByTestId('stepcard')).toBeVisible();
  await firstFix(page);
  await page.getByTestId('show-map').click();
  await expect(page.getByTestId('map-view')).toBeVisible();
  await expect(page.getByTestId('map-dest')).toHaveText('去 陈笃生医院');
  const d = await drawn(page);
  expect(d.route, JSON.stringify(d)).toBeGreaterThan(0);
  expect(d.dest, JSON.stringify(d)).toBe(1);
  expect(d.puck, JSON.stringify(d)).toBe(1);
});

test('我在哪 → 看地图 during a trip: "去 陈笃生医院", the trip route and her dot (never an empty "去")', async ({ page }) => {
  await toRoutes(page);
  await page.getByTestId('go-this-way').click();
  await expect(page.getByTestId('stepcard')).toBeVisible();
  await firstFix(page);
  await page.evaluate(() => (window as any).__howtogo.router.navigate('/where'));
  await page.getByTestId('where-map').click();
  await expect(page.getByTestId('map-view')).toBeVisible();
  await expect(page.getByTestId('map-dest')).toHaveText('去 陈笃生医院');
  const d = await drawn(page);
  expect(d.route, JSON.stringify(d)).toBeGreaterThan(0);
  expect(d.dest, JSON.stringify(d)).toBe(1);
  expect(d.puck, JSON.stringify(d)).toBe(1);
});

test('我在哪 → 看地图 with no trip and no plan: "你在这里", centred on her dot, no "去"', async ({ page }) => {
  await hermetic(page);
  await onboarded(page, { lang: 'zh', textSize: 'standard', motion: 'off', theme: 'light' });
  await page.goto('/where?demo=1');
  await page.waitForFunction(() => '__howtogo' in window);
  await page.getByTestId('where-map').click({ timeout: 15_000 });
  await expect(page.getByTestId('map-dest')).toHaveText('你在这里');
  const d = await drawn(page);
  expect(d.route).toBe(0);
  expect(d.puck, JSON.stringify(d)).toBe(1);
  const centred = await page.evaluate(() => {
    const host = document.querySelector('[data-testid=map-view] [data-testid=map]') as HTMLElement & { __howtogoMap?: any };
    const map = host.__howtogoMap.map;
    const dot = map.getSource('puck').serialize().data.features.find((f: any) => f.properties.kind === 'dot').geometry.coordinates;
    const p = map.project(dot);
    const c = map.getCanvas().getBoundingClientRect();
    return { x: p.x / c.width, y: p.y / c.height, zoom: map.getZoom() };
  });
  expect(centred.zoom, JSON.stringify(centred)).toBeGreaterThanOrEqual(15.5);
  expect(Math.abs(centred.x - 0.5), JSON.stringify(centred)).toBeLessThan(0.1);
});
