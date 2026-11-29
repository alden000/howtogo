/**
 * QA 2.0.3 acceptance: the night "no service" message (independent of the Developer's e2e/night-203, which runs on
 * the gallery build). Here: the RELEASE build, the real web platform, hermetic stubs, no live OneMap.
 *
 * The /api/route stub plays a Worker whose OneMap call failed with a 503: it answers what the shipped decision
 * (src/shared/src/noService.ts, the same function the Worker uses) says for the time the APP sent. So the chain
 * "app clock → requested time → decision → H3 copy" is exercised end to end, with only OneMap faked.
 *  - pinned 02:30 SGT → 404 no_service_now → routes-late: exact zh / en copy, 2.0.4 inline taxi block (big
 *    给司机看地址 / Show the driver → driver card, Book with Grab, Book with CDG Zig; the 2.0.3 叫车 → Help is gone),
 *    no retry.
 *  - pinned 10:15 SGT (outside 00:30–05:30) → 502 upstream_unavailable → the outage copy 现在找不到路 with retry.
 *
 * Privacy (owner rules): no personal email, no owner domains/URLs/IPs/hostnames anywhere in here.
 */
import { expect, test, type Page } from '@playwright/test';
import { boot20, need, tid, typedSearch } from './h20';
import { isNoServiceNow, minuteOfDay } from '../../../src/shared/src/noService';

const COPY = {
  zh: { t: '现在太晚了，地铁和巴士都停了。', b: '早上5点半以后再试，或者叫德士。', driver: '给司机看地址', grab: '用 Grab 叫车', cdg: '用 CDG Zig 叫车' },
  en: { t: "It's late. The trains and buses have stopped.", b: 'Try again after 5:30 in the morning, or take a taxi.', driver: 'Show the driver', grab: 'Book with Grab', cdg: 'Book with CDG Zig' },
} as const;

/** A Worker whose OneMap call answered 503, deciding with the shipped function on the app's requested time. */
function onemap503(seen: string[]) {
  return (u: URL) => {
    const time = u.searchParams.get('time') ?? '';
    seen.push(time);
    return isNoServiceNow({ minute: minuteOfDay(time), failure: '5xx' })
      ? { status: 404, body: { error: { code: 'no_service_now', message: 'No trains or buses run at this time.' } } }
      : { status: 502, body: { error: { code: 'upstream_unavailable', message: 'The transport data service is not responding.' } } };
  };
}

/** Home → typed search → first row (Route options; no route card in an error state). */
async function toRoutes(page: Page) {
  await typedSearch(page);
  await tid(page, 'search-result-0').click();
}

async function bootAt(page: Page, sgt: string, lang: 'zh' | 'en', seen: string[]) {
  await page.clock.setFixedTime(new Date(`2026-11-18T${sgt}:00+08:00`));
  await boot20(page, { lang, clock: false, api: { route: onemap503(seen) } });
}

for (const lang of ['zh', 'en'] as const) {
  test(`02:30 SGT, OneMap 503 → no_service_now: exact ${lang} copy, taxi + driver card, no retry`, async ({ page }) => {
    const seen: string[] = [];
    await bootAt(page, '02:30', lang, seen);
    await toRoutes(page);
    const late = await need(page, 'state-routes-late');
    expect(seen.length, 'the app asked for a route').toBeGreaterThan(0);
    expect(seen.every((t) => t.startsWith('02:30')), `requested times ${seen}`).toBe(true);
    const text = (await late.innerText()).replace(/\s+/g, ' ');
    expect(text).toContain(COPY[lang].t);
    expect(text).toContain(COPY[lang].b);
    await expect(tid(page, 'routes-taxi')).toHaveCount(0); // 2.0.3 叫车 → Help sheet: removed in 2.0.4
    await expect(late.getByTestId('routes-driver')).toHaveText(COPY[lang].driver);
    await expect(late.getByTestId('late-taxi-grab')).toHaveText(COPY[lang].grab);
    await expect(late.getByTestId('late-taxi-cdg')).toHaveText(COPY[lang].cdg);
    for (const id of ['routes-driver', 'late-taxi-grab', 'late-taxi-cdg']) await expect(late.getByTestId(id)).toBeVisible();
    await expect(tid(page, 'sheet-help')).toHaveCount(0);
    await expect(tid(page, 'routes-retry')).toHaveCount(0);
    await expect(tid(page, 'state-routes-error')).toHaveCount(0);
    await tid(page, 'routes-driver').click();
    await need(page, 'driver-card');
    await expect(tid(page, 'driver-name')).toHaveText('Tan Tock Seng Hospital'); // the trip destination, not Home
  });
}

test('10:15 SGT (outside 00:30–05:30), OneMap 503 → real outage: 现在找不到路 with retry, no night copy', async ({ page }) => {
  const seen: string[] = [];
  await bootAt(page, '10:15', 'zh', seen);
  await toRoutes(page);
  const err = await need(page, 'state-routes-error');
  expect(seen.every((t) => t.startsWith('10:15')), `requested times ${seen}`).toBe(true);
  await expect(err).toContainText('现在找不到路');
  await need(page, 'routes-retry');
  await expect(tid(page, 'state-routes-late')).toHaveCount(0);
  await expect(page.getByText(COPY.zh.t)).toHaveCount(0);
});

test('05:30 SGT (window end, exclusive), OneMap 503 → outage copy, not the night copy', async ({ page }) => {
  const seen: string[] = [];
  await bootAt(page, '05:30', 'zh', seen);
  await toRoutes(page);
  await need(page, 'state-routes-error');
  await expect(tid(page, 'state-routes-late')).toHaveCount(0);
});
