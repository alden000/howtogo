/**
 * QA-88 regression, ported from the retired 1.x qa/tests/m3.spec.ts: the transit data and alerts logic
 * (arrival chip states, polling budget, alerts cache). Demo scenarios `?scn=bus:…` (M3 AC 39) or live mode
 * with /api answered by Playwright (h20 api20). Time rules use the Playwright clock.
 */
import { expect, test, type Page } from '@playwright/test';
import { boot20, FIXED, tid, toGuide, toRoute } from './h20';
import { stubs, type W } from '../m2helpers';
import { demo, start, toKind } from './reg';

test.use({ serviceWorkers: 'block' });
const n = (calls: string[], p: string) => calls.filter((c) => c.startsWith(p)).length;
/** Live mode: Home → route → guidance → manual 下一步 to the wait step. */
async function toWait(page: Page) {
  await toGuide(page);
  for (let i = 0; i < 6 && (await tid(page, 'stepcard').first().getAttribute('data-kind')) !== 'wait-bus'; i++) await tid(page, 'next').click();
  expect(await tid(page, 'stepcard').first().getAttribute('data-kind')).toBe('wait-bus');
}
const chipOnWait = async (page: Page, scn: string) => {
  await demo(page, { path: `/?demo=1&demoMs=100000&scn=${scn}` });
  await start(page);
  await toKind(page, 'board_bus');
  return tid(page, 'arrchip').first();
};

test('reg M3 AC 4: monitored = false → "约 8 分钟", 按时间表, no 实时 claim', async ({ page }) => {
  const chip = await chipOnWait(page, 'bus:estimated');
  await expect(chip).toHaveAttribute('data-state', 'estimated');
  await expect(chip).toContainText('约 8 分钟');
  await expect(chip).toContainText('按时间表');
  await expect(chip).not.toContainText('实时');
});

test('reg M3 AC 5: freshness — live → 刚刚更新; > 60 s old → "约", no 实时; > 3 min old → no-data state', async ({ page }) => {
  const chip = await chipOnWait(page, 'bus:live');
  await expect(chip).toContainText('刚刚更新');
  await page.goto('/?demo=1&demoMs=100000&scn=bus:stale');
  await page.waitForFunction(() => '__howtogo' in window);
  await expect(tid(page, 'arrchip').first()).toContainText('约 4 分钟');
  await expect(tid(page, 'arrchip').first()).not.toContainText('实时');
  await page.goto('/?demo=1&demoMs=100000&scn=bus:old');
  await page.waitForFunction(() => '__howtogo' in window);
  await expect(tid(page, 'arrchip').first()).toHaveAttribute('data-state', 'nodata');
  await expect(tid(page, 'arrchip').first()).not.toContainText(/\d+ 分钟/);
});

for (const scn of ['empty', 'not_configured'])
  test(`reg M3 AC 6: no data (${scn}) → 暂时没有到站时间, never a number; guidance unaffected`, async ({ page }) => {
    const chip = await chipOnWait(page, `bus:${scn}`);
    await expect(chip).toHaveAttribute('data-state', 'nodata');
    await expect(chip).toContainText('暂时没有到站时间');
    await expect(chip).not.toContainText(/\d+ 分钟/);
    await expect(tid(page, 'instr')).toBeVisible();
  });

test('reg M3 AC 6 live: upstream 502 → no-data chip, never a fixture number', async ({ page }) => {
  await boot20(page, { api: { bus: () => ({ status: 502 }) } });
  await toWait(page);
  const chip = tid(page, 'arrchip').first();
  await expect(chip).toHaveAttribute('data-state', 'nodata');
  await expect(chip).not.toContainText(/\d+ 分钟/);
});

test('reg M3 AC 7: arrival polling 20 s only while a chip is visible and the page is visible; none on Home', async ({ page }) => {
  await stubs(page);
  await page.clock.install({ time: FIXED });
  const calls = await boot20(page, { clock: false, voices: 'real' });
  await expect(tid(page, 'home-voice')).toBeVisible();
  await page.clock.runFor(65_000);
  expect(n(calls, '/api/bus-arrival'), 'no polling on Home').toBe(0);
  await toWait(page);
  await expect(tid(page, 'arrchip').first()).toBeVisible();
  await expect.poll(() => n(calls, '/api/bus-arrival')).toBeGreaterThanOrEqual(1);
  const c0 = n(calls, '/api/bus-arrival');
  await page.clock.runFor(61_000);
  await expect.poll(() => n(calls, '/api/bus-arrival') - c0).toBeGreaterThanOrEqual(2);
  expect(n(calls, '/api/bus-arrival') - c0, '≈ 3 polls per minute, not more').toBeLessThanOrEqual(4);
  await page.evaluate(() => (window as unknown as W).__setVis('hidden'));
  const c1 = n(calls, '/api/bus-arrival');
  await page.clock.runFor(120_000);
  expect(n(calls, '/api/bus-arrival') - c1, 'no polling while hidden').toBe(0);
  await page.evaluate(() => (window as unknown as W).__setVis('visible'));
  await expect.poll(() => n(calls, '/api/bus-arrival') - c1).toBeGreaterThanOrEqual(1);
});

test('reg M3 AC 18: /api/alerts once on app open, cached 60 s across Search and Route options; offline → no call, no banner', async ({ page, context }) => {
  const calls = await boot20(page, {
    api: { alerts: { status: 200, body: { status: 'disrupted', minor: false, lines: [{ line: 'NSL', direction: 'Both', stations: ['NS17'], freePublicBus: [], freeShuttle: [] }], messages: [] } } },
  });
  await expect.poll(() => n(calls, '/api/alerts')).toBe(1);
  await toRoute(page);
  expect(n(calls, '/api/alerts'), 'within the 60 s cache').toBe(1);
  const off = await context.newPage();
  await context.setOffline(true);
  const c = n(calls, '/api/alerts');
  await off.goto('/').catch(() => {});
  await off.waitForTimeout(500);
  expect(n(calls, '/api/alerts') - c).toBe(0);
  await expect(off.getByTestId('disruption')).toHaveCount(0);
  await context.setOffline(false);
});
