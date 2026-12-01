/**
 * 2.0.2 map decisions (owner OK): every on-demand map is CREATED at its target camera, so MapLibre never starts at
 * zoom 12 and eases in (the coarse z13/z14 placeholder tiles the owner saw as blur), and it stays north-up (bearing 0,
 * flat) so OneMap's raster labels are never upside down; her heading is only the cone on the dot.
 * Request logs: every OneMap tile URL the page asks for from the moment 看地图 is tapped (tiles answered 204, hermetic).
 * 2.0.2-rc.4: Default_HD at tileSize 128: camera zoom Z draws level round(Z + 2), never past OneMap's z19.
 */
import { expect, test, type Page } from '@playwright/test';
import { hermetic, onboarded } from './util';
import { stableGuidance } from './stable';

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });

const TTSH = { name: 'Tan Tock Seng Hospital', zh: '陈笃生医院', address: '11 Jalan Tan Tock Seng Singapore 308433', postal: '308433', lat: 1.32135, lng: 103.8465 };

async function toRoutes(page: Page, motion: 'on' | 'off' = 'off') {
  await hermetic(page);
  await stableGuidance(page, {});
  await onboarded(page, { lang: 'zh', textSize: 'standard', motion, theme: 'light' });
  await page.addInitScript((to) => {
    if (!sessionStorage.getItem('howtogo.plan')) sessionStorage.setItem('howtogo.plan', JSON.stringify({ from: null, to, options: [], selected: 0 }));
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: () => Promise.resolve({ release: () => Promise.resolve(), addEventListener() {} }) } });
  }, TTSH);
  await page.goto('/routes?demo=1&demoMs=100000');
  await page.waitForFunction(() => '__howtogo' in window);
  await expect(page.getByTestId('route-card')).toBeVisible({ timeout: 15_000 });
}

/** Records OneMap tile requests (style + level) from now on. */
function tileLog(page: Page) {
  const urls = new Set<string>();
  page.on('request', (r) => {
    if (r.url().startsWith('https://www.onemap.gov.sg/maps/tiles/')) urls.add(r.url());
  });
  return {
    urls,
    levels: () =>
      [...urls].map((u) => {
        const m = /\/maps\/tiles\/(\w+)\/(\d+)\/\d+\/\d+\.png$/.exec(u)!;
        return { style: m[1]!, z: Number(m[2]) };
      }),
  };
}

/** 2.0.6: the walk step's mini map is created and has its tiles (so they are not counted for 看地图). */
async function miniSettled(page: Page) {
  if (!(await page.getByTestId('minimap').count())) return;
  await page.waitForFunction(() => (window as unknown as { __howtogoLog: string[] }).__howtogoLog.some((l) => l.startsWith('minimap:ready')), undefined, { timeout: 20_000 });
  await page.waitForFunction(() => (document.querySelector('[data-testid=minimap] .mm-host') as any)?.__howtogoMini?.map.areTilesLoaded(), undefined, { timeout: 20_000 });
  await page.waitForTimeout(500);
}

const hookJs = () => {
  const host = (document.querySelector('[data-testid=map-view] [data-testid=map]') ?? document.querySelector('[data-testid=map-view] .maplibregl-map')!) as HTMLElement & { __howtogoMap?: any };
  return host.__howtogoMap ?? (host.parentElement as any).__howtogoMap;
};

/** Waits until the map is idle and the tile request set has stopped growing; returns levels, camera and what is drawn. */
async function settle(page: Page, log: ReturnType<typeof tileLog>) {
  await page.waitForFunction(() => (window as unknown as { __howtogoLog: string[] }).__howtogoLog.some((l) => l.startsWith('map:ready')), undefined, { timeout: 20_000 });
  let last = -1;
  await expect
    .poll(async () => {
      const n = log.urls.size;
      const moving = await page.evaluate(`(${hookJs.toString()})().map.isMoving()`);
      const same = n === last && !moving;
      last = n;
      return same && n > 0;
    }, { intervals: [500, 500, 500, 500, 1000], timeout: 20_000 })
    .toBe(true);
  const cam = (await page.evaluate(`(() => { const h = (${hookJs.toString()})(); const m = h.map; const d = (id) => (m.getSource(id)?.serialize?.().data ?? { features: [] }).features;
    return { zoom: m.getZoom(), bearing: m.getBearing(), pitch: m.getPitch(), ts: m.getSource('onemap').tileSize,
      route: d('route').length, dest: d('marks').filter((f) => f.properties.kind === 'dest').length, puck: d('puck').filter((f) => f.properties.kind === 'dot').length }; })()`)) as {
    zoom: number; bearing: number; pitch: number; ts: number; route: number; dest: number; puck: number;
  };
  const levels = log.levels();
  const hist: Record<number, number> = {};
  for (const l of levels) hist[l.z] = (hist[l.z] ?? 0) + 1;
  return { cam, levels, hist };
}

test('walk step → 看地图: opens at zoom 17 (z19 tiles) — no z12–z14 placeholder requests; north-up while the heading turns', async ({ page }, info) => {
  test.setTimeout(90_000); // rc.4: ~32 z19 tiles redrawn per compass frame on SwiftShader; a loaded host hit 60 s once
  await toRoutes(page, 'on');
  await page.getByTestId('go-this-way').click();
  await expect(page.getByTestId('stepcard')).toBeVisible();
  await page.evaluate(() => (window as any).__howtogo.platform.fake.step());
  // 2.0.6: the walk step's mini map loads its own tiles first; count only what 看地图 asks for.
  await miniSettled(page);
  const log = tileLog(page);
  await page.getByTestId('show-map').click();
  await expect(page.getByTestId('map-view')).toBeVisible();
  const r = await settle(page, log);
  const note = `walk 看地图: zoom ${r.cam.zoom.toFixed(2)}, ${r.levels.length} tile requests by level ${JSON.stringify(r.hist)}`;
  info.annotations.push({ type: 'tiles', description: note });
  console.log(`[tiles] ${note}`);
  expect(r.cam.ts).toBe(128);
  expect(r.cam.zoom).toBeCloseTo(17, 5);
  expect(new Set(r.levels.map((l) => l.style))).toEqual(new Set(['Default_HD']));
  expect(r.levels.filter((l) => l.z <= 15), note).toEqual([]);
  expect(r.levels.every((l) => l.z === 19), note).toBe(true); // OneMap's deepest real level; z20 is 0 bytes
  // route, her dot and the destination are still drawn
  expect(r.cam.route).toBeGreaterThan(0);
  expect(r.cam.puck).toBe(1);
  expect(r.cam.dest).toBe(1);
  // north-up and flat, and it stays so while the compass turns her 180° (the cone follows)
  expect(r.cam.bearing).toBe(0);
  expect(r.cam.pitch).toBe(0);
  await page.waitForFunction(() => (window as unknown as { __howtogoLog: string[] }).__howtogoLog.includes('heading:watch'), undefined, { timeout: 20_000 });
  const turn = (await page.evaluate(`(async () => {
    const h = (${hookJs.toString()})();
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    let maxBearing = 0, maxPitch = 0;
    for (let i = 0; i <= 120; i++) {
      const e = new Event('deviceorientationabsolute');
      Object.assign(e, { absolute: true, alpha: (i * 1.5) % 360, beta: 70, gamma: 0 }); // heading 360 → 180
      window.dispatchEvent(e);
      await wait(16);
      maxBearing = Math.max(maxBearing, Math.abs(h.map.getBearing()));
      maxPitch = Math.max(maxPitch, Math.abs(h.map.getPitch()));
    }
    await wait(400);
    return { maxBearing, maxPitch, cone: h.cone(), bearing: h.map.getBearing() };
  })()`)) as { maxBearing: number; maxPitch: number; cone: number | null; bearing: number };
  expect(turn.maxBearing, JSON.stringify(turn)).toBe(0);
  expect(turn.maxPitch).toBe(0);
  expect(turn.bearing).toBe(0);
  expect(turn.cone, JSON.stringify(turn)).not.toBeNull();
  expect(Math.abs(((((turn.cone! - 180) % 360) + 540) % 360) - 180)).toBeLessThanOrEqual(6);
});

test('route overview (H3 → 看地图): opens fitted — every tile request at the fitted level, none coarser; north-up', async ({ page }, info) => {
  await toRoutes(page);
  const log = tileLog(page);
  await page.getByTestId('routes-map').click();
  await expect(page.getByTestId('map-view')).toBeVisible();
  const r = await settle(page, log);
  const fitLevel = Math.round(r.cam.zoom + 2);
  const note = `H3 overview: zoom ${r.cam.zoom.toFixed(2)} (level ${fitLevel}), ${r.levels.length} tile requests by level ${JSON.stringify(r.hist)}`;
  info.annotations.push({ type: 'tiles', description: note });
  console.log(`[tiles] ${note}`);
  expect(r.levels.filter((l) => l.z < fitLevel), note).toEqual([]);
  expect(r.levels.filter((l) => l.z <= 13), note).toEqual([]);
  expect(r.levels.filter((l) => l.z > 19), note).toEqual([]);
  expect(r.cam.bearing).toBe(0);
  expect(r.cam.route).toBeGreaterThan(0);
  expect(r.cam.dest).toBe(1);
});

test('我在哪 → 看地图 (no trip): opens on her dot at zoom 16 (z18 tiles), no zoom-12 start', async ({ page }, info) => {
  await hermetic(page);
  await onboarded(page, { lang: 'zh', textSize: 'standard', motion: 'off', theme: 'light' });
  await page.goto('/where?demo=1');
  await page.waitForFunction(() => '__howtogo' in window);
  await expect(page.getByTestId('where-map')).toBeVisible({ timeout: 15_000 });
  const log = tileLog(page);
  await page.getByTestId('where-map').click();
  await expect(page.getByTestId('map-dest')).toHaveText('你在这里');
  const r = await settle(page, log);
  const note = `我在哪: zoom ${r.cam.zoom.toFixed(2)}, ${r.levels.length} tile requests by level ${JSON.stringify(r.hist)}`;
  info.annotations.push({ type: 'tiles', description: note });
  console.log(`[tiles] ${note}`);
  expect(r.cam.zoom).toBeCloseTo(16, 5);
  expect(r.levels.filter((l) => l.z <= 15), note).toEqual([]);
  expect(r.levels.every((l) => l.z === 18), note).toBe(true);
  expect(r.cam.puck).toBe(1);
  expect(r.cam.bearing).toBe(0);
});
