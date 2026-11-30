/**
 * QA-88 regression, ported from the retired 1.x qa/tests/m5.spec.ts: service worker update / offline, chunk
 * reload, API cache expiry, security headers and delete-all privacy. Release build on the QA preview (SW on
 * where the test needs it) and the local Worker (qa/playwright.config.ts) for headers and the share delete.
 * The two-build SW upgrade / downgrade drill lives in v20 migration.spec.ts (AC 63).
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { QA_WORKER_PORT } from '../../playwright.config';
import { boot20, tid } from './h20';
import { logOf, runUntil, spoken, stubs } from '../m2helpers';
import { demo, start } from './reg';

const WORKER = `http://127.0.0.1:${QA_WORKER_PORT}`;
const HOME = { home: { name: 'Toa Payoh Central', address: 'Toa Payoh Central Singapore 310177', lat: 1.33465, lng: 103.8491 }, others: [] };
const HOME20 = HOME.home;
const MEI = { name: '美玲', relation: 'daughter', phone: '+6591234567', callMe: '妈妈', lang: 'zh' };
async function controlled(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}
let ipSeq = 0;
const nextIp = () => `192.0.2.${((test.info().workerIndex * 40 + ++ipSeq) % 250) + 1}`;
const liveCtx = (b: Browser) =>
  b.newContext({
    extraHTTPHeaders: { 'CF-Connecting-IP': nextIp() },
    baseURL: WORKER,
    locale: 'zh-CN',
    timezoneId: 'Asia/Singapore',
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
    geolocation: { latitude: 1.33465, longitude: 103.8491 },
    permissions: ['geolocation'],
  });

test('reg M5 AC 18: a chunk that fails to load triggers ONE clean reload, never a loop', async ({ browser }) => {
  const ctx = await browser.newContext({ baseURL: test.info().project.use.baseURL, serviceWorkers: 'block', viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
  const page = await ctx.newPage();
  await page.route(/\/assets\/Settings-[\w-]+\.js$/, (r) => r.fulfill({ status: 404, body: 'gone' }));
  let loads = 0;
  page.on('load', () => loads++);
  await boot20(page, { places: { home: HOME20, others: [] }, clock: false, path: '/' });
    await page.waitForFunction(() => '__howtogo' in window);
  await tid(page, 'nav-settings').click();
  await expect.poll(() => loads, { timeout: 10_000 }).toBe(2);
  await page.waitForFunction(() => '__howtogo' in window);
  await expect.poll(() => logOf(page), { timeout: 10_000 }).toContain('chunk:reload-skipped');
  await page.waitForTimeout(4000);
  expect(loads, 'initial load + exactly one reload').toBe(2);
  await ctx.close();
});

test('reg M5 expired API cache entries are never served offline and are deleted; fresh ones are served (L1 fact 2)', async ({ page, context }) => {
  await boot20(page, { clock: false, path: '/' });
  await controlled(page);
  await page.evaluate(async () => {
    const c = await caches.open('api-v1');
    const put = (u: string, ageMs: number) => c.put(u, new Response('{"results":[]}', { headers: { 'content-type': 'application/json', 'x-sw-cached-at': String(Date.now() - ageMs) } }));
    await put('/api/search?q=old', 25 * 3600_000);
    await put('/api/search?q=fresh', 60_000);
    await put('/api/route?a=old', 11 * 60_000);
  });
  // QA (2.0.5): h20's api20 stubs /api at context level since QA-100, and a context route answers the SW's own
  // fetch even offline, so an expired entry looked "served". Drop the stub: only the SW cache may answer now.
  await context.unroute('**/api/**');
  await context.setOffline(true);
  const got = await page.evaluate(async () => {
    const f = async (u: string) => {
      try {
        return (await fetch(u)).status;
      } catch {
        return 'net-error';
      }
    };
    return { old: await f('/api/search?q=old'), fresh: await f('/api/search?q=fresh'), route: await f('/api/route?a=old') };
  });
  await context.setOffline(false);
  expect(got).toEqual({ old: 'net-error', fresh: 200, route: 'net-error' });
  const left = await page.evaluate(async () => (await (await caches.open('api-v1')).keys()).map((r) => new URL(r.url).pathname + new URL(r.url).search));
  // Re-check 1.0.0-rc1: Home caches its own fresh alerts/lifts/revgeocode answers after controlled()'s reload (legit,
  // within TTL), so judge only the seeded entries rather than the whole cache.
  expect(left.filter((k) => /[?&](q|a)=(old|fresh)$/.test(k)).sort()).toEqual(['/api/search?q=fresh']);
});

test('reg M5 AC 19: offline active trip (release build, SW) — steps, alerts, voice and arrival work with no network', async ({ page, context }) => {
  test.setTimeout(90_000);
  await demo(page);
  await controlled(page);
  await page.waitForFunction(() => '__howtogo' in window);
  await start(page);
  await context.setOffline(true);
  await runUntil(page, 'alert:next');
  await runUntil(page, 'trip:arrived');
  expect((await spoken(page)).length).toBeGreaterThan(2);
  await context.setOffline(false);
});

test('reg M5 AC 32: security headers on HTML — CSP, nosniff, Permissions-Policy geolocation=self, no-referrer on /t/* and /setup', async ({ request }) => {
  for (const p of ['/', '/settings', '/privacy', '/t/abcdefghjkmn', '/setup']) {
    const r = await request.get(`${WORKER}${p}`);
    const h = r.headers();
    expect(h['content-security-policy'], p).toBeTruthy();
    expect(h['x-content-type-options'], p).toBe('nosniff');
    // The family page and /setup never need location: geolocation=() is stricter than "self" and accepted.
    expect(h['permissions-policy'], p).toMatch(/^\/(t|setup)/.test(p) ? /geolocation=\((self)?\)/ : /geolocation=\(self\)/);
    if (/^\/(t|setup)/.test(p)) expect(h['referrer-policy'], p).toBe('no-referrer');
  }
});

test('reg M5 Delete all my data: live share stopped first (family sees it end), then localStorage, sessionStorage, Cache Storage, IndexedDB emptied', async ({ browser }) => {
  test.setTimeout(90_000);
  const ctx = await liveCtx(browser);
  const page = await ctx.newPage();
  await page.route(/onemap\.gov\.sg|fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 204 }));
  await stubs(page);
  const order: string[] = [];
  page.on('request', (r) => /\/api\/share\//.test(r.url()) && r.method() === 'DELETE' && order.push('DELETE'));
  // Settings is not reachable during a trip (resume → guidance), so the live share here is a Help-only share on the
  // real Worker (the other kind that outlives a screen), created over the API and stored as the app stores it.
  const r = await ctx.request.post('/api/share', { data: { destName: '陈笃生医院', lang: 'zh', senderName: '妈妈' } });
  expect(r.status()).toBe(201);
  const sh = (await r.json()) as { id: string; ownerToken: string; viewPath: string };
  await page.goto('/?realshare=1');
  // Seeded once (not by an init script, which would re-seed after the delete-all reload).
  await page.evaluate(
    ([s, c, p]) => {
      localStorage.setItem('howtogo.settings', JSON.stringify({ onboarded: true, motion: 'on', name: '陈' }));
      localStorage.setItem('howtogo.whatsnew.v1', 'seen');
      localStorage.setItem('howtogo.family.v1', JSON.stringify([c]));
      localStorage.setItem('howtogo.places', JSON.stringify(p));
      localStorage.setItem('howtogo.recents.v2', JSON.stringify([{ to: { name: 'Bishan MRT', lat: 1.3511, lng: 103.8485 }, date: '2026-11-17', done: true }]));
      localStorage.setItem('howtogo.prefs.m34', JSON.stringify({ myPhone: '+6587654321' }));
      localStorage.setItem('howtogo.helpshare.v1', JSON.stringify({ ...(s as object), expiresAt: '2099-01-01T00:00:00Z', fam: null }));
    },
    [sh, MEI, HOME] as const,
  );
  await page.evaluate(async () => {
    sessionStorage.setItem('qa.seeded', '1');
    for (const n of ['api-v1', 'tiles-v1', 'trip-tiles-v1', 'runtime-v1']) await (await caches.open(n)).put(`/x-${n}`, new Response('x'));
    await new Promise<void>((res, rej) => {
      const r = indexedDB.open('qa-db', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('s');
      r.onsuccess = () => (r.result.close(), res());
      r.onerror = () => rej(r.error);
    });
  });
  await page.goto('/settings');
  await page.getByTestId('setting-row-more').click();
  await page.getByTestId('delete-all').click();
  await page.getByTestId('delete-all-go').click();
  await page.waitForURL((u) => u.pathname === '/', { timeout: 15_000 });
  await page.waitForTimeout(1000);
  expect(order, 'share DELETE sent').toContain('DELETE');
  const g = await ctx.request.get(`/api/share/${sh.id}`);
  const st = g.status() === 200 ? (await g.json()).status : g.status();
  expect(['ended', 404, 410]).toContain(st);
  const left = await page.evaluate(async () => ({
    local: Object.keys(localStorage),
    session: Object.keys(sessionStorage),
    caches: (await caches.keys()).filter((k) => !k.startsWith('shell-')),
    idb: (await indexedDB.databases()).map((d) => d.name),
  }));
  // The fresh app may write empty defaults on boot; nothing of hers may survive.
  const dump = await page.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(localStorage))));
  test.info().annotations.push({ type: 'localStorage-after', description: dump.slice(0, 400) });
  expect(dump, 'no personal data left').not.toMatch(/美玲|Toa Payoh|Bishan|\+65|ownerToken|onboarded":true|"陈"/);
  expect(left.local.filter((k) => !/^howtogo\.(schema|settings|recents\.v2|family\.v1|places|prefs\.m34|whatsnew\.v1)$/.test(k)), 'unexpected keys after delete-all').toEqual([]);
  expect(left.session).not.toContain('qa.seeded');
  expect(left.caches).toEqual([]);
  expect(left.idb).toEqual([]);
  await ctx.close();
});
