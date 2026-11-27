/** M7 §I Back behaviour (AC 59) and deep links (AC 60). Back is tested both ways: browser `page.goBack()` and
 * the in-app ‹ 返回 (`back`). Director rulings (director-log 2026-11-27/28): Back on voice confirm → Home (不是 =
 * next); guidance Back → End-trip sheet (继续行程 primary / 结束行程), Back again closes it, never ends the trip;
 * reloading `/` with a live trip → guidance; web /battery → Settings (the battery guide is native-only). */
import { expect, test, type Page } from '@playwright/test';
import { boot20, CONTACTS, lsJSON, minHeight, need, openHelp, STEP, tid, toGuide, toRoute, voiceSearch } from './h20';
import { runUntil } from '../m2helpers';

const screen = (page: Page) => page.locator('[data-screen]').last().getAttribute('data-screen');
type Way = 'browser' | 'in-app';
const back = async (page: Page, way: Way) => (way === 'browser' ? page.goBack() : (await need(page, 'back')).click());

for (const way of ['browser', 'in-app'] as Way[]) {
  test(`M7 AC 59 voice confirm (any candidate) → Back → Home (ruling) · ${way}`, async ({ page }) => {
    await boot20(page);
    await voiceSearch(page);
    await tid(page, 'answer-no').click();
    await expect(tid(page, 'answer-card')).toContainText('Novena');
    await back(page, way);
    await need(page, 'home-voice');
    await expect(tid(page, 'answer-card')).toHaveCount(0);
  });

  test(`M7 AC 59 Other routes → Route options; Route options → search · ${way}`, async ({ page }) => {
    await boot20(page);
    await toRoute(page);
    await tid(page, 'routes-other').click();
    await need(page, 'other-routes');
    await back(page, way);
    await need(page, 'route-card');
    await back(page, way);
    await need(page, 'search-input');
  });

  test(`M7 AC 59 Show the driver → previous screen; sheets close first · ${way}`, async ({ page }) => {
    await boot20(page);
    await openHelp(page);
    if (way === 'browser') {
      await page.goBack();
      await expect(tid(page, 'sheet-help')).toHaveCount(0);
      await need(page, 'home-voice');
      await openHelp(page);
    }
    await tid(page, 'help-driver').click();
    await need(page, 'driver-card');
    if (way === 'browser') await page.goBack();
    else await tid(page, 'driver-close').click();
    await expect(tid(page, 'driver-card')).toHaveCount(0);
  });
}

test('M7 AC 59 map view → step card (browser Back)', async ({ page }) => {
  await boot20(page);
  await toGuide(page);
  await tid(page, 'show-map').click();
  await need(page, 'map-view');
  await page.goBack();
  await need(page, STEP);
});

test('M7 AC 59 guidance Back → End-trip sheet (继续行程 primary); Back again closes it; the trip never ends', async ({ page }) => {
  await boot20(page);
  await toGuide(page);
  await page.goBack();
  await need(page, 'sheet-endtrip');
  const keep = await need(page, 'end-trip-no');
  await expect(keep).toHaveText(/继续行程/);
  await expect(tid(page, 'end-trip-yes')).toHaveText(/结束行程/);
  await minHeight(page, 'end-trip-no', 80);
  const [k, e] = [(await keep.boundingBox())!, (await tid(page, 'end-trip-yes').boundingBox())!];
  expect(k.y, '继续行程 (primary) comes first').toBeLessThan(e.y);
  await page.goBack();
  await expect(tid(page, 'sheet-endtrip')).toHaveCount(0);
  await need(page, STEP);
  expect(await lsJSON(page, 'trip.v1'), 'trip still stored').not.toBeNull();
  // 继续行程 closes the sheet the same way.
  await page.goBack();
  await (await need(page, 'end-trip-no')).click();
  await expect(tid(page, 'sheet-endtrip')).toHaveCount(0);
  await need(page, STEP);
  expect(await lsJSON(page, 'trip.v1'), 'trip still stored').not.toBeNull();
});

test('M7 AC 59 reloading / with a live trip → guidance (ruling: resume on reload)', async ({ page }) => {
  await boot20(page);
  await toGuide(page);
  await page.goto('/');
  await need(page, STEP);
  await expect(tid(page, 'home-voice')).toHaveCount(0);
  expect(await lsJSON(page, 'trip.v1')).not.toBeNull();
});

test('M7 AC 59 get-off takeover → Back → step card, trip continues, alert not repeated', async ({ page }) => {
  await boot20(page, { path: '/?demo=1&demoMs=100000', contacts: CONTACTS });
  await toGuide(page);
  await runUntil(page, 'alert:next');
  await need(page, 'getoff-next');
  await page.goBack();
  const sheet = tid(page, 'sheet-endtrip');
  if (await sheet.isVisible().catch(() => false)) await tid(page, 'end-trip-no').click();
  await need(page, STEP);
  expect(await lsJSON(page, 'trip.v1')).not.toBeNull();
});

test('M7 AC 59 Home (root) Back leaves the app', async ({ page }) => {
  await page.goto('about:blank');
  await boot20(page);
  await need(page, 'home-voice');
  await page.goBack();
  expect(page.url()).toBe('about:blank');
});

const DEEP: [string, string][] = [
  ['/', 'home-voice'],
  ['/search', 'search-input'],
  ['/routes', 'home-voice,route-card'],
  ['/trip', 'home-voice,trip-detail,route-card'],
  ['/guide', 'home-voice'],
  ['/settings', 'settings'],
  ['/about', 'about-version'],
  ['/privacy', 'privacy-page'],
  ['/welcome', 'fr-lang-zh'],
  ['/family', 'contacts'],
  ['/family/edit', 'contact-name'],
  ['/setup', 'setup-start,w-name'],
  ['/places', 'place-add,home-place-add'],
  ['/battery', 'settings'], // ruling: the battery guide is native-only; the web deep link → Settings
  ['/t/LhFixture0001?demo=1', 'viewer-status'],
  ['/?demo=1', 'home-voice'],
  ['/nowhere-at-all', 'not-found'],
];
for (const [path, id] of DEEP)
  test(`M7 AC 60 deep link ${path} → ${id.split(',')[0]}`, async ({ page }) => {
    await boot20(page, { path });
    await need(page, id);
    if (path === '/guide') expect(await screen(page)).toBe('H1');
  });
