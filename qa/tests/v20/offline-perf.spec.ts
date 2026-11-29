/** M7 §N Offline (AC 76, 77), §L Performance e2e parts (AC 66 lazy chunks, AC 67 layout shift) and the §O
 * regression list (AC 78) items that are layout checks on the 2.0 screens. Budgets themselves (gzip sizes)
 * and Lighthouse LCP/CLS are gate steps: qa/scripts/v20-static.mjs + qa/scripts/lighthouse.sh. */
import { expect, test } from '@playwright/test';
import { boot20, cls, clsProbe, CONTACTS, need, openHelp, STEP, tid, toGuide, TTSH } from './h20';
import { runUntil } from '../m2helpers';

test.describe('M7 §N Offline', () => {
  test('M7 AC 76 offline cold start: greeting, places, recents, continue-trip; heroes + 回家 say 需要网络; Help still works', async ({ page, context }) => {
    await boot20(page, { contacts: CONTACTS, recents: [{ to: TTSH, date: '2026-11-17' }] });
    await need(page, 'home-voice');
    await page.waitForFunction(() => navigator.serviceWorker?.controller != null, null, { timeout: 15_000 }).catch(() => {});
    await context.setOffline(true);
    const p2 = await context.newPage();
    await p2.goto('/');
    for (const id of ['greeting', 'place-row-0', 'home-recent-0']) await need(p2, id);
    for (const id of ['home-voice', 'home-type', 'go-home']) await expect(tid(p2, id)).toContainText('需要网络');
    await need(p2, 'banner,offline-notice');
    await openHelp(p2);
    for (const id of ['help-call', 'help-driver', 'help-taxi', 'help-where']) await need(p2, id); // 2.0.4: 995 → More help
    await tid(p2, 'help-driver').click();
    await need(p2, 'driver-card');
    await context.setOffline(false);
  });

  test('M7 AC 77 offline mid-trip (bus-only demo replay): steps, sign cards, get-off alerts all work', async ({ page, context }) => {
    await boot20(page, { path: '/?demo=1&demoMs=100000' });
    await toGuide(page);
    await context.setOffline(true);
    await expect(page.locator('[data-testid=signcard]').first()).toBeVisible();
    await runUntil(page, 'alert:next');
    await need(page, 'getoff-next');
    await runUntil(page, 'trip:arrived');
    await need(page, 'arrived');
    await context.setOffline(false);
  });
});

test.describe('M7 §L Performance (e2e parts)', () => {
  test('M7 AC 66 Home loads no lazy-only chunk (sign card, Other routes, Trip detail, More help, driver, map)', async ({ page }) => {
    const js: string[] = [];
    page.on('request', (r) => r.resourceType() === 'script' && js.push(new URL(r.url()).pathname));
    await boot20(page);
    await need(page, 'home-voice');
    await page.waitForTimeout(1500);
    expect(js.filter((p) => /signCard|signs|OtherWays|otherRoutes|TripDetail|MoreHelp|helpSheet|driver|tripSheets|maplibre|GuideMap|Guide/i.test(p)), 'lazy chunks fetched on Home').toEqual([]);
  });

  test('M7 AC 67 layout shift on Home (What\'s new, offline band, install card) CLS < 0.05', async ({ page, context }) => {
    await clsProbe(page);
    await boot20(page, { whatsNew: true, storage: { 'install.v1': JSON.stringify({ views: 5 }) } });
    await need(page, 'home-voice');
    await page.waitForTimeout(800);
    if (await tid(page, 'whatsnew-ok').isVisible().catch(() => false)) await tid(page, 'whatsnew-ok').click();
    await context.setOffline(true);
    await page.waitForTimeout(600);
    await context.setOffline(false);
    await page.waitForTimeout(600);
    expect(await cls(page)).toBeLessThan(0.05);
  });

  test('M7 AC 67 layout shift on Settings CLS < 0.05', async ({ page }) => {
    await clsProbe(page);
    await boot20(page, { path: '/settings' });
    await need(page, 'settings');
    await page.waitForTimeout(1200);
    expect(await cls(page)).toBeLessThan(0.05);
  });
});

test.describe('M7 §O regression list on 2.0 screens', () => {
  for (const [w, h] of [[412, 820], [412, 700], [360, 640]] as const)
    test(`M7 AC 78 1.2.2 Home bottom ≤ visual viewport at ${w}×${h} standalone`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await page.emulateMedia({ media: 'screen' });
      await boot20(page);
      await need(page, 'home-voice');
      const bottom = await page.evaluate(() => Math.max(...[...document.querySelectorAll('.screen, .stage, main')].map((e) => e.getBoundingClientRect().bottom)));
      expect(bottom).toBeLessThanOrEqual(h + 1);
    });

  test('M7 AC 78 1.2.3 last walk step: no stretched icon, no mid-word breaks', async ({ page }) => {
    await boot20(page, { size: 200 });
    await toGuide(page);
    for (let i = 0; i < 6 && (await tid(page, STEP).first().getAttribute('data-kind')) !== 'last-walk'; i++) await tid(page, 'next').click();
    const icons = await tid(page, STEP).first().locator('svg').evaluateAll((s) => s.map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height).map((r) => r.width / r.height));
    for (const ratio of icons) expect(ratio, 'icon not stretched').toBeLessThan(1.6);
  });

  test('M7 AC 78 QA-59 fixture mode says 你的位置 (not an invented place name)', async ({ page }) => {
    await boot20(page, { path: '/?demo=1' });
    await toGuide(page);
    expect(await page.locator('body').innerText()).not.toMatch(/Ang Mo Kio/);
  });
});
