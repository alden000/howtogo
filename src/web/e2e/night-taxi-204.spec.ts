/**
 * 2.0.4 owner night-taxi feedback: at night (Worker `no_service_now`) H3 shows the taxi block for THIS destination
 * inline (big Show the driver → the trip destination, Book with Grab, Book with CDG Zig); the help sheet's driver
 * card follows the trip destination even at home; 打 995 lives in More help, not the main help sheet.
 * Fixture data only (fictional home; the destination's address comes from a stubbed reverse geocoder).
 */
import { expect, test, type Page } from '@playwright/test';
import { hermetic, onboarded } from './util';

const HOME = { name: 'Blk 79 Toa Payoh Lor 4', address: '79 Lorong 4 Toa Payoh Singapore 310079', postal: '310079', lat: 1.3355, lng: 103.8505 };
const TO = { name: 'The Beo Crescent', lat: 1.2889, lng: 103.8287 };

// She is at home (≈20 m from Home): the old card showed Home here.
test.use({
  serviceWorkers: 'block',
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  isMobile: true,
  hasTouch: true,
  geolocation: { latitude: HOME.lat + 0.00018, longitude: HOME.lng, accuracy: 10 },
  permissions: ['geolocation'],
});

const tid = (page: Page, id: string) => page.getByTestId(id);

async function night(page: Page, lang: 'zh' | 'en' = 'zh') {
  await hermetic(page);
  await page.clock.setFixedTime(new Date('2026-11-30T03:24:00+08:00'));
  await page.route('**/api/**', (r) => {
    const p = new URL(r.request().url()).pathname;
    if (p === '/api/route') return r.fulfill({ status: 404, json: { error: { code: 'no_service_now', message: 'x' } } });
    if (p === '/api/revgeocode') {
      const lat = Number(new URL(r.request().url()).searchParams.get('lat'));
      return r.fulfill({ json: lat < 1.3 ? { name: 'The Beo Crescent', address: '1 Beo Crescent Singapore 169999', postal: '169999', block: '1' } : { name: HOME.name, address: HOME.address, postal: HOME.postal, block: '79' } });
    }
    if (p === '/api/health') return r.fulfill({ json: { ok: true } });
    return r.fulfill({ status: 404, json: { error: { code: 'not_found' } } });
  });
  await onboarded(page, { lang });
  await page.addInitScript(
    (x) => {
      localStorage.setItem('howtogo.places', JSON.stringify({ home: x.home, others: [] }));
      sessionStorage.setItem('howtogo.plan', JSON.stringify({ from: null, to: x.to, options: [], selected: 0 }));
    },
    { home: HOME, to: TO },
  );
  await page.goto('/routes');
  await expect(tid(page, 'state-routes-late')).toBeVisible();
}

const openHelp = async (page: Page) => {
  await tid(page, 'bar-help').first().click();
  await expect(tid(page, 'sheet-help')).toBeVisible();
};

test.describe('H3 at night: taxi block for this destination (2.0.4)', () => {
  test('inline Show the driver + Grab + CDG Zig; no 叫车 → help sheet; copy and origin line kept', async ({ page }) => {
    await night(page);
    const panel = tid(page, 'state-routes-late');
    await expect(panel).toContainText('现在太晚了，地铁和巴士都停了。');
    await expect(panel).toContainText('早上5点半以后再试，或者叫德士。');
    await expect(tid(page, 'routes-from')).toBeVisible();
    await expect(tid(page, 'routes-taxi')).toHaveCount(0);
    await expect(tid(page, 'routes-driver')).toHaveText('给司机看地址');
    for (const id of ['late-taxi-grab', 'late-taxi-cdg']) await expect(panel.getByTestId(id)).toBeVisible();
    await expect(panel.getByTestId('late-taxi-grab')).toHaveText('用 Grab 叫车');
    await expect(panel.getByTestId('late-taxi-cdg')).toHaveText('用 CDG Zig 叫车');
    await expect(panel).toContainText('叫车会打开别的应用，车费由他们收。');
    await expect(tid(page, 'sheet-help')).toHaveCount(0);
  });

  test('Show the driver = the trip destination, not Home, while she is at home', async ({ page }) => {
    await night(page);
    await tid(page, 'routes-driver').click();
    await expect(tid(page, 'driver-name')).toHaveText('The Beo Crescent');
    await expect(tid(page, 'driver-postal')).toHaveText('169999');
    await expect(tid(page, 'driver-card')).not.toContainText(HOME.postal);
    await expect(tid(page, 'driver-switch-home')).toBeVisible();
    await expect(tid(page, 'driver-switch-dest')).toHaveCount(0);
  });

  test('help sheet during the plan: driver row and 叫车 row both show the trip destination; 995 only in More help', async ({ page }) => {
    await night(page);
    await openHelp(page);
    await expect(tid(page, 'help-995')).toHaveCount(0);
    await tid(page, 'help-driver').click();
    await expect(tid(page, 'driver-name')).toHaveText('The Beo Crescent');
    await page.goBack();
    await expect(tid(page, 'sheet-help')).toBeVisible();
    await tid(page, 'help-taxi').click();
    for (const id of ['htaxi-grab', 'htaxi-cdg']) await expect(tid(page, id)).toBeVisible();
    await tid(page, 'htaxi-driver').click();
    await expect(tid(page, 'driver-name')).toHaveText('The Beo Crescent');
    await page.goBack();
    await tid(page, 'help-more').click();
    await expect(tid(page, 'sheet-morehelp')).toBeVisible();
    await expect(tid(page, 'help-995')).toHaveText('打 995');
    await tid(page, 'help-995').click();
    await expect(tid(page, 'call-995')).toBeVisible();
  });

  test('en copy', async ({ page }) => {
    await night(page, 'en');
    await expect(tid(page, 'state-routes-late')).toContainText('Try again after 5:30 in the morning, or take a taxi.');
    await expect(tid(page, 'routes-driver')).toHaveText('Show the driver');
    await expect(tid(page, 'late-taxi-grab')).toHaveText('Book with Grab');
    await expect(tid(page, 'late-taxi-cdg')).toHaveText('Book with CDG Zig');
    await openHelp(page);
    await expect(tid(page, 'help-taxi')).toHaveText('Get a taxi');
    await tid(page, 'help-more').click();
    await expect(tid(page, 'help-995')).toHaveText('Call 995');
  });

  test('v2-H3-late-light-100-zh', async ({ page }) => {
    await night(page);
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot('v2-H3-late-light-100-zh.png', { animations: 'disabled', fullPage: true });
  });
});
