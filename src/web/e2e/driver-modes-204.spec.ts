/**
 * 2.0.4-rc.2 driver card modes, strict (Director "2.0.4 preview phone check"):
 * - Destination: 请载我到 · Please take me to + the trip destination.
 * - Home: 请载我回家 · Please take me home + the saved Home; no Home (or a Home that is only "我现在的位置") → the calm
 *   还没设好家的地址 state with the set-home action; never the current location, never 请载我到 + 我现在的位置.
 * - Here: 我在这里 · I am here + the address; else the nearest bus stop (近巴士站); else 找不到地址 with small
 *   coordinates; 正在找地址… while looking.
 * - The switch row always names the other modes of the card shown.
 * Plus the hidden /lab/taxi page (6 Grab links, noindex). Fixture data only (fictional Home).
 * Re-record (Developer only): qa/scripts/dev-e2e-docker.sh e2e/driver-modes-204.spec.ts --update-snapshots
 */
import { expect, test, type Page, type Route } from '@playwright/test';
import { hermetic, onboarded } from './util';

const HOME = { name: 'Blk 79 Toa Payoh Lor 4', address: '79 Lorong 4 Toa Payoh Singapore 310079', postal: '310079', lat: 1.3355, lng: 103.8505 };
const TO = { name: 'The Beo Crescent', lat: 1.2889, lng: 103.8287 };
const HERE = { latitude: 1.4386, longitude: 103.8039 };

test.use({
  serviceWorkers: 'block',
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  isMobile: true,
  hasTouch: true,
  geolocation: { ...HERE, accuracy: 10 },
  permissions: ['geolocation'],
});

type Rev = 'address' | 'stop' | 'none';
const REV: Record<Rev, (r: Route) => Promise<void>> = {
  address: (r) => r.fulfill({ json: { name: 'Blk 693B', address: '693B Woodlands Avenue 6 Singapore 732693', postal: '732693' } }),
  stop: (r) => r.fulfill({ json: { name: '', address: '', postal: '', sample: true, stop: { code: '46971', name: 'Blk 693B', road: 'Woodlands Ave 6', m: 40 } } }),
  none: (r) => r.fulfill({ status: 404, json: { error: { code: 'not_found' } } }),
};

interface Boot {
  home?: unknown;
  rev?: Rev;
  night?: boolean;
  /** Hold every revgeocode answer until this resolves. */
  hold?: Promise<void>;
  lang?: 'zh' | 'en';
}
async function boot(page: Page, path: string, o: Boot = {}) {
  await hermetic(page);
  await page.clock.setFixedTime(new Date(o.night ? '2026-11-30T03:24:00+08:00' : '2026-11-18T10:15:00+08:00'));
  await page.route('**/api/**', async (r) => {
    const url = new URL(r.request().url());
    if (url.pathname === '/api/route') return r.fulfill({ status: 404, json: { error: { code: 'no_service_now', message: 'x' } } });
    if (url.pathname === '/api/revgeocode') {
      // The trip destination's back-fill (lat < 1.3) always has an address.
      if (Number(url.searchParams.get('lat')) < 1.3) return r.fulfill({ json: { name: 'The Beo Crescent', address: '1 Beo Crescent Singapore 169999', postal: '169999' } });
      if (o.hold) await o.hold;
      return REV[o.rev ?? 'address'](r);
    }
    if (url.pathname === '/api/health') return r.fulfill({ json: { ok: true } });
    return r.fulfill({ status: 404, json: { error: { code: 'not_found' } } });
  });
  await onboarded(page, { lang: o.lang ?? 'zh' });
  await page.addInitScript(
    (x) => {
      localStorage.setItem('howtogo.places', JSON.stringify({ home: x.home ?? undefined, others: [] }));
      if (x.night) sessionStorage.setItem('howtogo.plan', JSON.stringify({ from: null, to: x.to, options: [], selected: 0 }));
    },
    { home: o.home === undefined ? HOME : o.home, to: TO, night: !!o.night } as Record<string, unknown>,
  );
  await page.goto(path);
  await page.evaluate(() => document.fonts.ready);
}
const tid = (page: Page, id: string) => page.getByTestId(id);
const shot = (page: Page, name: string) => expect(page).toHaveScreenshot(`${name}.png`, { animations: 'disabled' });
const switches = (page: Page) => tid(page, 'sheet-driver').locator('[data-testid^="driver-switch-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.slice(14)));
const openDriverFromHelp = async (page: Page) => {
  await tid(page, 'bar-help').first().click();
  await tid(page, 'help-driver').click();
  await expect(tid(page, 'sheet-driver')).toBeVisible();
};

test.describe('H10 modes (2.0.4-rc.2)', () => {
  test('Destination → Home → Here: each lead matches its card, the switch row names the other two', async ({ page }) => {
    await boot(page, '/routes', { night: true });
    await tid(page, 'routes-driver').click();
    await expect(tid(page, 'driver-lead')).toHaveText('请载我到 · Please take me to');
    await expect(tid(page, 'driver-name')).toHaveText('The Beo Crescent');
    expect(await switches(page)).toEqual(['home', 'here']);
    await tid(page, 'driver-switch-home').click();
    await expect(tid(page, 'driver-lead')).toHaveText('请载我回家 · Please take me home');
    await expect(tid(page, 'driver-name')).toHaveText(HOME.name);
    await expect(tid(page, 'driver-postal')).toHaveText('310079');
    expect(await switches(page)).toEqual(['dest', 'here']);
    await tid(page, 'driver-switch-here').click();
    await expect(tid(page, 'driver-lead')).toHaveText('我在这里 · I am here');
    await expect(tid(page, 'driver-name')).toHaveText('Blk 693B');
    await expect(tid(page, 'driver-postal')).toHaveText('732693');
    expect(await switches(page)).toEqual(['dest', 'home']);
    await expect(tid(page, 'sheet-driver')).toHaveAttribute('data-mode', 'here');
  });

  test('no Home: calm 还没设好家的地址 + set-home action (→ the set-home search), never the current location', async ({ page }) => {
    await boot(page, '/settings', { home: null });
    await openDriverFromHelp(page);
    await expect(tid(page, 'driver-nohome')).toContainText('还没设好家的地址');
    await expect(tid(page, 'sheet-driver')).not.toContainText('我现在的位置');
    await expect(tid(page, 'sheet-driver')).not.toContainText('请载我到');
    expect(await switches(page)).toEqual(['here']);
    await tid(page, 'driver-sethome').click();
    await expect(page).toHaveURL(/\/search\?mode=home/);
  });

  test('the owner preview case: Home saved as "我现在的位置" without an address → the no-Home state (en copy too)', async ({ page }) => {
    await boot(page, '/settings', { home: { name: '我现在的位置', lat: HERE.latitude, lng: HERE.longitude }, rev: 'none', lang: 'en' });
    await openDriverFromHelp(page);
    await expect(tid(page, 'driver-nohome')).toContainText("Home isn't set yet");
    await expect(tid(page, 'sheet-driver')).not.toContainText('我现在的位置');
    await expect(tid(page, 'driver-card')).toHaveCount(0);
  });

  test('Here: 正在找地址… while looking, then the address', async ({ page }) => {
    let release!: () => void;
    const hold = new Promise<void>((r) => (release = r));
    await boot(page, '/settings', { hold });
    await openDriverFromHelp(page);
    await tid(page, 'driver-switch-here').click();
    await expect(tid(page, 'driver-card')).toHaveAttribute('data-kind', 'finding');
    await expect(tid(page, 'driver-name')).toHaveText('正在找地址…');
    await expect(tid(page, 'driver-lead')).toHaveText('我在这里 · I am here');
    release();
    await expect(tid(page, 'driver-name')).toHaveText('Blk 693B');
  });

  test('Here, no address: the nearest bus stop from the stop index (近巴士站 "Blk 693B" (46971), road)', async ({ page }) => {
    await boot(page, '/where', { rev: 'stop' });
    await tid(page, 'where-driver').click();
    await expect(tid(page, 'driver-lead')).toHaveText('我在这里 · I am here');
    await expect(tid(page, 'driver-pre')).toHaveText('近巴士站 · Near bus stop');
    await expect(tid(page, 'driver-name')).toHaveText('“Blk 693B” (46971)');
    await expect(tid(page, 'driver-addr')).toHaveText('Woodlands Ave 6');
    await expect(tid(page, 'driver-card')).not.toContainText('1.4386');
    await shot(page, 'v2-H10-here-stop-light-100-zh');
  });

  test('Here, no address and no stop: 找不到地址 with the coordinates small, not as the headline', async ({ page }) => {
    await boot(page, '/where', { rev: 'none' });
    await tid(page, 'where-driver').click();
    await expect(tid(page, 'driver-card')).toHaveAttribute('data-kind', 'notfound');
    await expect(tid(page, 'driver-name')).toHaveText('找不到地址');
    await expect(tid(page, 'driver-addr')).toHaveText('Address not found');
    await expect(tid(page, 'driver-coords')).toHaveText('1.43860, 103.80390');
    const big = await tid(page, 'driver-name').evaluate((e) => Number.parseFloat(getComputedStyle(e).fontSize));
    const small = await tid(page, 'driver-coords').evaluate((e) => Number.parseFloat(getComputedStyle(e).fontSize));
    expect(small).toBeLessThanOrEqual(18);
    expect(big).toBeGreaterThan(small * 1.5);
    await shot(page, 'v2-H10-here-none-light-100-zh');
  });
});

test.describe('/lab/taxi (hidden Grab link test page)', () => {
  test('6 numbered real links, each URL shown under its button; noindex; not linked from the app', async ({ page }) => {
    await boot(page, '/lab/taxi');
    await expect(tid(page, 'lab-taxi')).toBeVisible();
    for (let n = 1; n <= 6; n++) {
      const a = tid(page, `lab-grab-${n}`);
      await expect(a).toHaveJSProperty('tagName', 'A');
      const href = await a.getAttribute('href');
      expect(href).toBeTruthy();
      await expect(tid(page, `lab-url-${n}`)).toHaveText(href!);
      expect(href).not.toContain('browser_fallback_url');
    }
    expect(await tid(page, 'lab-grab-1').getAttribute('href')).toBe(
      'intent://open?screenType=BOOKING&dropOffLatitude=1.321400&dropOffLongitude=103.845900&dropOffAddress=Tan+Tock+Seng+Hospital#Intent;scheme=grab;package=com.grabtaxi.passenger;end',
    );
    expect(await tid(page, 'lab-grab-3').getAttribute('href')).toMatch(/^grab:\/\/open\?screenType=BOOKING&/);
    expect(await tid(page, 'lab-grab-6').getAttribute('href')).toBe('intent://open?screenType=BOOKING#Intent;scheme=grab;package=com.grabtaxi.passenger;end');
    await expect(tid(page, 'lab-current')).toContainText('1'); // rc.3: Book with Grab uses variant 1
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
    await page.goto('/settings');
    await expect(page.locator('a[href*="/lab"]')).toHaveCount(0);
  });
});
