/**
 * 2.0.3 owner report: at 02:30 SGT a route for now answered 502 upstream_unavailable and H3 said the service was not
 * responding. The Worker now answers `404 no_service_now` in the night window (00:30–05:30 SGT, isNoServiceNow);
 * H3 shows calm copy with the taxi / driver-card actions. A real outage keeps the "can't find the way" panel.
 * Fixture data only (fictional places).
 */
import { expect, test, type Page } from '@playwright/test';
import { hermetic, onboarded } from './util';

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });

const FROM = { name: 'Jurong East MRT Station', address: '10 Jurong East Street 12 Singapore 609690', postal: '609690', lat: 1.3331, lng: 103.7422 };
const TO = { name: 'Bedok MRT Station', address: '315 New Upper Changi Road Singapore 467347', postal: '467347', lat: 1.3249, lng: 103.9295 };
const tid = (page: Page, id: string) => page.getByTestId(id);

async function openRoutes(page: Page, route: { status: number; code: string }, lang: 'zh' | 'en' = 'zh') {
  await hermetic(page);
  await page.clock.setFixedTime(new Date('2026-11-29T02:30:00+08:00'));
  await page.route('**/api/**', (r) => {
    const p = new URL(r.request().url()).pathname;
    if (p === '/api/route') return r.fulfill({ status: route.status, json: { error: { code: route.code, message: 'x' } } });
    if (p === '/api/health') return r.fulfill({ json: { ok: true } });
    return r.fulfill({ status: 404, json: { error: { code: 'not_found' } } });
  });
  await onboarded(page, { lang });
  await page.addInitScript((x) => sessionStorage.setItem('howtogo.plan', JSON.stringify({ from: x.from, to: x.to, options: [], selected: 0 })), { from: FROM, to: TO });
  await page.goto('/routes');
}

test.describe('H3 at night (2.0.3)', () => {
  test('no_service_now → 现在太晚了 + taxi and driver card, not the outage panel', async ({ page }) => {
    await openRoutes(page, { status: 404, code: 'no_service_now' });
    const panel = tid(page, 'state-routes-late');
    await expect(panel).toBeVisible();
    await expect(panel).toContainText('现在太晚了，地铁和巴士都停了。');
    await expect(panel).toContainText('早上5点半以后再试，或者叫德士。');
    await expect(tid(page, 'state-routes-error')).toHaveCount(0);
    await expect(tid(page, 'routes-retry')).toHaveCount(0);
    await expect(tid(page, 'routes-taxi')).toContainText('叫车');
    await tid(page, 'routes-driver').click();
    await expect(tid(page, 'sheet-driver')).toBeVisible();
  });

  test('en copy', async ({ page }) => {
    await openRoutes(page, { status: 404, code: 'no_service_now' }, 'en');
    const panel = tid(page, 'state-routes-late');
    await expect(panel).toContainText("It's late. The trains and buses have stopped.");
    await expect(panel).toContainText('Try again after 5:30 in the morning, or take a taxi.');
    await expect(tid(page, 'routes-taxi')).toContainText('Get a taxi');
  });

  test('taxi opens Help', async ({ page }) => {
    await openRoutes(page, { status: 404, code: 'no_service_now' });
    await tid(page, 'routes-taxi').click();
    await expect(tid(page, 'sheet-help')).toBeVisible();
  });

  test('a real outage (502 upstream_unavailable) keeps the 现在找不到路 panel with retry', async ({ page }) => {
    await openRoutes(page, { status: 502, code: 'upstream_unavailable' });
    await expect(tid(page, 'state-routes-error')).toBeVisible();
    await expect(tid(page, 'routes-retry')).toBeVisible();
    await expect(tid(page, 'state-routes-late')).toHaveCount(0);
  });
});
