/**
 * 2.0 flow round (M7 AC 59/60/64): the new deep links and their Back targets (H3a → H3 → H1, Settings subpage → S,
 * F1 pages → F1-lang, H10w), and What's new 2.0 once after an upgrade (never on a fresh install). Mock mode, no network.
 */
import { expect, test, type Page } from '@playwright/test';
import { hermetic, logOf, onboarded } from './util';

const TTSH = { name: 'Tan Tock Seng Hospital', zh: '陈笃生医院', address: '11 Jalan Tan Tock Seng Singapore 308433', postal: '308433', lat: 1.32135, lng: 103.8465 };
const screen = (page: Page) => page.locator('.stage > .screen').first();

async function go(page: Page, path: string) {
  await hermetic(page);
  await page.goto(`${path}${path.includes('?') ? '&' : '?'}mock=1`);
  await page.waitForFunction(() => '__howtogo' in window);
}

test.describe('2.0 deep links and Back (AC 59/60)', () => {
  // QA-97 (qa/reports/2.0.2.md §1): H3a needs a plan with options to compare; seed one (mock mode fills the options)
  // before the deep link. Without a plan, H3a correctly sends her Home (the control test below).
  test('/routes/other seeds H3 and Home under it', async ({ page }) => {
    await onboarded(page);
    await page.addInitScript((to) => {
      if (!sessionStorage.getItem('howtogo.plan')) sessionStorage.setItem('howtogo.plan', JSON.stringify({ from: null, to, options: [], selected: 0 }));
    }, TTSH);
    await go(page, '/routes'); // mock mode fills plan.options
    await expect(page.getByTestId('route-card').first()).toBeVisible();
    await expect.poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('howtogo.plan') || '{}').options?.length ?? 0)).toBeGreaterThan(0);
    await go(page, '/routes/other'); // the deep link, now with something to compare
    await expect(screen(page)).toHaveAttribute('data-screen', 'routes_other');
    await page.goBack();
    await expect(screen(page)).toHaveAttribute('data-screen', 'routes');
    await page.goBack();
    await expect(screen(page)).toHaveAttribute('data-screen', 'home');
  });

  test('/routes/other with no plan: nothing to compare, H3a sends her Home', async ({ page }) => {
    await onboarded(page);
    await go(page, '/routes/other');
    await expect(screen(page)).toHaveAttribute('data-screen', 'home');
  });

  test('/settings/size → Back → Settings → Back → Home; /where → Back → Home', async ({ page }) => {
    await onboarded(page);
    await go(page, '/settings/size');
    await expect(screen(page)).toHaveAttribute('data-screen', 'settings_sub');
    await page.goBack();
    await expect(screen(page)).toHaveAttribute('data-screen', 'settings');
    await page.goBack();
    await expect(screen(page)).toHaveAttribute('data-screen', 'home');
    await go(page, '/where');
    await expect(screen(page)).toHaveAttribute('data-screen', 'where');
    await page.goBack();
    await expect(screen(page)).toHaveAttribute('data-screen', 'home');
  });

  test('first run: /welcome/size → Back → /welcome (a root, no Home under it)', async ({ page }) => {
    await go(page, '/welcome/size');
    await expect(screen(page)).toHaveAttribute('data-screen', 'welcome_step');
    await page.goBack();
    await expect(screen(page)).toHaveAttribute('data-screen', 'welcome');
    expect(await page.evaluate(() => (history.state as { idx: number }).idx)).toBe(0);
  });
});

test.describe("What's new 2.0 (AC 64)", () => {
  test('an upgraded 1.3 user sees it once; Got it stamps settings.whatsNewSeen', async ({ page }) => {
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('seeded')) {
        sessionStorage.setItem('seeded', '1');
        localStorage.setItem('howtogo.schema', '1');
        localStorage.setItem('howtogo.settings', JSON.stringify({ onboarded: true, lang: 'zh' }));
        localStorage.setItem('howtogo.whatsnew.v1', 'seen'); // the 1.0 sheet was seen; 2.0 still shows once
        localStorage.setItem('howtogo.homeNudge.v1', '1');
      }
    });
    await go(page, '/');
    const sheet = page.getByTestId('sheet-whatsnew');
    await expect(sheet).toBeVisible();
    await page.getByTestId('whatsnew-ok').click();
    await expect(sheet).toBeHidden();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('howtogo.settings') ?? '{}').whatsNewSeen)).toBe('2.0');
    expect(await page.evaluate(() => localStorage.getItem('howtogo.schema'))).toBe('2');
    expect(await logOf(page)).toContain('whatsnew:shown');
    await page.reload();
    await page.waitForFunction(() => '__howtogo' in window);
    await expect(screen(page)).toHaveAttribute('data-screen', 'home');
    await expect(page.getByTestId('sheet-whatsnew')).toHaveCount(0);
  });

  test('a fresh install never sees it (first run instead)', async ({ page }) => {
    await go(page, '/');
    await expect(page.getByTestId('sheet-whatsnew')).toHaveCount(0);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('howtogo.settings') ?? '{}').whatsNewSeen)).toBe('2.0');
  });
});
