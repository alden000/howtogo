/**
 * Round B 2.0 screens (STYLE-GUIDE v2.0 H3, H3a, H5 step kinds, H6, H6b, H12, G1, G-all, M, end trip): v2 baselines
 * (`v2-{frame}-{state}-{theme}-{size}-{lang}.png`) and the 1.x fixes that must survive the rebuild:
 *  1.2.2 the guidance band + card + map row stay inside the visible viewport (--app-h);
 *  1.2.3 the last walk step draws a sign card, no stretched icon, no mid-word break;
 *  never invent: with no stop index (`?scn=stops:none`) the pole card shows only her bus, no "+N", no road.
 * Demo platform + mock API (no network). The plan is seeded (H3 is reached without Home, which round A rebuilds).
 */
import { expect, test, type Page } from '@playwright/test';
import { hermetic, onboarded } from './util';
import { stableGuidance } from './stable';

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });

type W = Window & { __howtogo: any; __howtogoLog: string[] };
const TTSH = { name: 'Tan Tock Seng Hospital', zh: '陈笃生医院', address: '11 Jalan Tan Tock Seng Singapore 308433', postal: '308433', lat: 1.32135, lng: 103.8465 };

async function toRoutes(page: Page, o: { lang?: 'zh' | 'en'; size?: 100 | 200; theme?: 'light' | 'dark'; scn?: string; reduce?: boolean } = {}) {
  await hermetic(page);
  await stableGuidance(page); // QA-87: zh + en voices (no 1.5 s trip-note race), clock pinned ("HH:MM 到")
  if (o.theme) await page.emulateMedia({ colorScheme: o.theme, reducedMotion: o.reduce ? 'reduce' : 'no-preference' });
  await onboarded(page, { lang: o.lang ?? 'zh', textSize: o.size === 200 ? 'xxlarge' : 'standard', motion: 'off', theme: o.theme ?? 'light' });
  await page.addInitScript((to) => {
    if (!sessionStorage.getItem('howtogo.plan')) sessionStorage.setItem('howtogo.plan', JSON.stringify({ from: null, to, options: [], selected: 0 }));
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: () => Promise.resolve({ release: () => Promise.resolve(), addEventListener() {} }) } });
  }, TTSH);
  await page.goto(`/routes?demo=1&demoMs=100000${o.scn ? `&scn=${o.scn}` : ''}`);
  await page.waitForFunction(() => '__howtogo' in window);
  await expect(page.getByTestId('route-card')).toBeVisible({ timeout: 15_000 });
}

async function toGuide(page: Page, o: Parameters<typeof toRoutes>[1] = {}) {
  await toRoutes(page, o);
  await page.getByTestId('go-this-way').click();
  await expect(page.getByTestId('stepcard')).toBeVisible();
}

const kind = (page: Page) => page.getByTestId('stepcard').getAttribute('data-kind');
async function toKind(page: Page, k: string) {
  for (let i = 0; i < 8 && (await kind(page)) !== k; i++) await page.getByTestId('next').click();
  expect(await kind(page)).toBe(k);
}
const runUntil = (page: Page, line: string) =>
  page.evaluate(async (l) => {
    const w = window as unknown as W;
    for (let i = 0; i < 4000 && !w.__howtogoLog.includes(l); i++) {
      if (!w.__howtogo.platform.fake.step()) break;
      if (i % 4 === 3) await new Promise((r) => setTimeout(r, 0));
    }
    return w.__howtogoLog.includes(l);
  }, line);

const shot = (page: Page, name: string) => expect(page).toHaveScreenshot(`${name}.png`, { animations: 'disabled', mask: [page.locator('[data-testid=arrchip] .fresh')] });

test.describe('baselines', () => {
  for (const theme of ['light', 'dark'] as const)
    for (const size of [100, 200] as const) {
      test(`H3 best + H3a + H5 kinds · ${theme} ${size}`, async ({ page }) => {
        await toRoutes(page, { theme, size });
        await shot(page, `v2-H3-best-${theme}-${size}-zh`);
        await page.getByTestId('routes-other').click();
        await expect(page.getByTestId('other-routes')).toBeVisible();
        await shot(page, `v2-H3a-alternatives-${theme}-${size}-zh`);
        await page.goBack();
        await page.getByTestId('go-this-way').click();
        await expect(page.getByTestId('stepcard')).toBeVisible();
        for (const k of ['walk', 'wait-bus', 'ride-bus', 'last-walk']) {
          await toKind(page, k);
          if (k === 'wait-bus') await expect(page.getByTestId('arrchip')).toBeVisible();
          await page.waitForTimeout(300);
          await shot(page, `v2-H5-${k.replace('-', '')}-${theme}-${size}-zh`);
        }
      });
    }

  test('H6, H6b, H12, G1, G-all, end trip · light 100', async ({ page }) => {
    await toGuide(page);
    await page.getByTestId('pocket').click();
    await expect(page.getByTestId('pocket-view')).toBeVisible();
    await shot(page, 'v2-G1-walk-light-100-zh');
    await page.getByTestId('pocket-show').click();
    await page.getByTestId('step-no').click();
    await expect(page.getByTestId('sheet-allsteps')).toBeVisible();
    await shot(page, 'v2-G-all-light-100-zh');
    await page.goBack();
    await page.getByTestId('end').click();
    await expect(page.getByTestId('end-trip-no')).toBeVisible();
    await shot(page, 'v2-H5-endtrip-light-100-zh');
    await page.getByTestId('end-trip-no').click();
    expect(await runUntil(page, 'alert:next')).toBe(true);
    await expect(page.getByTestId('getoff-next')).toBeVisible();
    await shot(page, 'v2-H6-bus-light-100-zh');
    expect(await runUntil(page, 'alert:now')).toBe(true);
    await expect(page.getByTestId('getoff-now')).toBeVisible();
    await shot(page, 'v2-H6b-bus-light-100-zh');
    expect(await runUntil(page, 'trip:arrived')).toBe(true);
    await expect(page.getByTestId('arrived')).toBeVisible();
    await shot(page, 'v2-H12-notshared-light-100-zh');
  });
});

test('1.2.2: band, card and map row inside the visible viewport; Back → End sheet, Back again keeps the trip', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 700 });
  await toGuide(page, { size: 200 });
  const bottom = await page.evaluate(() => Math.max(...[...document.querySelectorAll('.b-guide, .b-gscroll, .b-band')].map((e) => e.getBoundingClientRect().bottom)));
  expect(bottom).toBeLessThanOrEqual(page.viewportSize()!.height + 1);
  await page.goBack();
  await expect(page.getByTestId('sheet-endtrip')).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId('sheet-endtrip')).toHaveCount(0);
  await expect(page.getByTestId('stepcard')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('howtogo.trip.v1'))).not.toBeNull();
});

for (const size of [100, 200] as const)
  test(`1.2.3: last walk step draws the destination card, no stretched icon, no mid-word break (${size} %)`, async ({ page }) => {
    await toGuide(page, { size });
    await toKind(page, 'last-walk');
    const card = page.getByTestId('stepcard');
    await expect(card.locator('[data-testid=signcard][data-kind=dest]')).toContainText('陈笃生医院');
    for (const r of await card.locator('svg').evaluateAll((s) => s.map((e) => e.getBoundingClientRect()).filter((b) => b.width && b.height).map((b) => b.width / b.height))) expect(r).toBeLessThan(1.6);
    const instr = await page.getByTestId('instr').evaluate((e) => ({ w: e.getBoundingClientRect().width, card: e.closest('section')!.getBoundingClientRect().width }));
    expect(instr.w / instr.card).toBeGreaterThan(0.55);
  });

test('never invent: no stop index → only her bus on the pole, no "+N", no road', async ({ page }) => {
  await toGuide(page, { scn: 'stops:none' });
  const pole = page.locator('[data-testid=signcard][data-kind=pole]');
  await expect(pole).toBeVisible();
  await expect(pole.getByTestId('sign-service')).toHaveCount(1);
  await expect(pole.getByTestId('sign-more')).toHaveCount(0);
  await expect(pole.getByTestId('sign-road')).toHaveCount(0);
});

test('map view is full screen on demand (never a strip); Back returns to the step card', async ({ page }) => {
  await toGuide(page);
  await expect(page.locator('.maplibregl-map')).toHaveCount(0);
  await page.getByTestId('show-map').click();
  await expect(page.getByTestId('map-view')).toBeVisible();
  await expect(page.getByTestId('map-credit').first()).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId('stepcard')).toBeVisible();
  await expect(page.locator('.maplibregl-map')).toHaveCount(0);
});
