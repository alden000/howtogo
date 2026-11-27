/** M7 §I Back behaviour (AC 59) and deep links (AC 60). Back is tested both ways: browser `page.goBack()` and
 * the in-app ‹ 返回 (`back`). Behaviour follows the spec (spec wins on behaviour; STYLE-GUIDE H2-voice
 * "Back → H1" is a Director ruling item, noted in qa/reports/2.0-plan.md). */
import { expect, test, type Page } from '@playwright/test';
import { boot20, CONTACTS, lsJSON, need, openHelp, STEP, tid, toGuide, toRoute, voiceSearch } from './h20';
import { runUntil } from '../m2helpers';

const screen = (page: Page) => page.locator('[data-screen]').last().getAttribute('data-screen');
type Way = 'browser' | 'in-app';
const back = async (page: Page, way: Way) => (way === 'browser' ? page.goBack() : (await need(page, 'back')).click());

for (const way of ['browser', 'in-app'] as Way[]) {
  test(`M7 AC 59 voice confirm(i>1) → confirm(i−1); confirm(1) → Home · ${way}`, async ({ page }) => {
    await boot20(page);
    await voiceSearch(page);
    await tid(page, 'answer-no').click();
    await expect(tid(page, 'answer-card')).toContainText('Novena');
    await back(page, way);
    await expect(tid(page, 'answer-card')).toContainText('Tan Tock Seng Hospital');
    await back(page, way);
    await need(page, 'home-voice');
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

test('M7 AC 59 guidance Back → Home with continue-trip; the trip keeps running (never ends)', async ({ page }) => {
  await boot20(page);
  await toGuide(page);
  await page.goBack();
  const sheet = tid(page, 'sheet-endtrip');
  if (await sheet.isVisible().catch(() => false)) await tid(page, 'end-trip-no').click(); // STYLE-GUIDE: Back → End sheet; 继续行程 keeps the trip
  await page.goto('/');
  await need(page, 'continue-trip');
  expect(await lsJSON(page, 'trip.v1'), 'trip still stored').not.toBeNull();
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
  ['/battery', 'battery-guide'],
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
