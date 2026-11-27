/**
 * QA-88 regression, ported from the retired 1.x qa/tests/m4.spec.ts: the share / family viewer protocol against
 * the real Worker (`wrangler dev --local --env test`, local workerd + Durable Objects, nothing sent to Cloudflare;
 * started by qa/playwright.config.ts). API-level writes + the /t/:id viewer page; the 2.0 senior share UI has
 * its own tests (v20 AC 53/54). Fixtures only; client IPs are RFC 5737 documentation addresses.
 */
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { QA_SHARE_TTL_S, QA_WORKER_PORT } from '../../playwright.config';

test.use({ serviceWorkers: 'block' });

const WORKER = `http://127.0.0.1:${QA_WORKER_PORT}`;

let ipSeq = 0;
const nextIp = () => `192.0.2.${(test.info().workerIndex * 40 + ++ipSeq) % 250 + 1}`;
const liveCtx = (b: Browser, extra: Parameters<Browser['newContext']>[0] = {}) =>
  b.newContext({ extraHTTPHeaders: { 'CF-Connecting-IP': nextIp() }, baseURL: WORKER, locale: 'zh-CN', timezoneId: 'Asia/Singapore', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block', geolocation: { latitude: 1.33465, longitude: 103.8491 }, permissions: ['geolocation'], ...extra });
const quiet = (p: Page) => p.route(/onemap\.gov\.sg|fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 204 }));

async function family(b: Browser, path: string, extra: Parameters<Browser['newContext']>[0] = {}) {
  const ctx = await liveCtx(b, { geolocation: undefined, permissions: [], ...extra });
  const page = await ctx.newPage();
  await quiet(page);
  await page.goto(path);
  return { ctx, page, v: page.getByTestId('viewer') };
}
async function apiShare(ctx: BrowserContext, body: Record<string, unknown> = {}) {
  const r = await ctx.request.post('/api/share', { data: { destName: '陈笃生医院', lang: 'zh', senderName: '妈妈', ...body } });
  expect(r.status(), await r.text()).toBe(201);
  return (await r.json()) as { id: string; ownerToken: string; viewPath: string };
}
async function apiPut(ctx: BrowserContext, s: { id: string; ownerToken: string }, data: Record<string, unknown>) {
  for (let i = 0; i < 6; i++) {
    const r = await ctx.request.put(`/api/share/${s.id}`, { headers: { Authorization: `Bearer ${s.ownerToken}` }, data: { updatedAt: Date.now(), ...data } });
    if (r.status() === 204) return;
    expect(r.status()).toBe(429);
    await new Promise((res) => setTimeout(res, 1000 * Number(r.headers()['retry-after'] ?? 1)));
  }
  throw new Error('PUT kept being rate limited');
}


test('reg M4 AC 17/23/24: /t/:id is a separate light entry — noindex, no-referrer, CSP, generic OG, no SW, no cookies, no third parties', async ({ browser }) => {
  const ctx = await liveCtx(browser);
  const s = await apiShare(ctx, { destName: 'Secret Clinic 123', senderName: 'Ah Ma' });
  const r = await ctx.request.get(s.viewPath);
  const hd = r.headers();
  const html = await r.text();
  expect(hd['x-robots-tag']).toMatch(/noindex/);
  expect(hd['referrer-policy']).toBe('no-referrer');
  expect(hd['content-security-policy'] ?? '').toMatch(/default-src 'self'|script-src 'self'/);
  expect(hd['set-cookie']).toBeUndefined();
  expect(html).toMatch(/<meta name="robots" content="noindex, nofollow"/);
  expect(html).toMatch(/og:title/);
  expect(html).not.toMatch(/Secret Clinic|Ah Ma/);
  const page = await ctx.newPage();
  const hosts = new Set<string>();
  page.on('request', (q) => hosts.add(new URL(q.url()).host));
  await quiet(page);
  await page.goto(s.viewPath);
  await expect(page.getByTestId('viewer')).toHaveAttribute('data-state', 'waiting');
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k !== 'howtogo.viewer.lang'))).toEqual([]);
  expect(await page.evaluate(() => document.cookie)).toBe('');
  expect(await page.locator('[data-testid=bar-help], [data-testid=home-voice], [data-testid=nav-help], [data-testid=to-field]').count(), 'no app chrome').toBe(0);
  expect([...hosts].filter((h) => !/^127\.0\.0\.1|onemap\.gov\.sg$/.test(h))).toEqual([]);
  await ctx.close();
});

test('reg M4 AC 20: WebSocket blocked → GET polling (15 s) still updates the family page', async ({ browser }) => {
  test.setTimeout(90_000);
  const ctx = await liveCtx(browser);
  const s = await apiShare(ctx);
  const f = await liveCtx(browser, { geolocation: undefined, permissions: [] });
  const page = await f.newPage();
  await quiet(page);
  await page.routeWebSocket(/\/live/, (ws) => ws.close());
  await page.goto(s.viewPath);
  await expect(page.getByTestId('viewer')).toHaveAttribute('data-state', 'waiting');
  await apiPut(ctx, s, { status: 'travelling', lat: 1.3346, lng: 103.8491, acc: 12, stepText: '在 139 号巴士上', step: { k: 'bus', svc: '139', stops: 3 } });
  await expect(page.getByTestId('viewer')).toHaveAttribute('data-state', 'bus', { timeout: 25_000 });
  await ctx.close();
  await f.close();
});

test('reg M4 AC 21 signal lost → "最后位置：N 分钟前" + not found; AC 13 help bypasses the 3 s limit, ≤ 1 help write/s', async ({ browser }) => {
  const ctx = await liveCtx(browser);
  const s = await apiShare(ctx);
  await apiPut(ctx, s, { status: 'travelling', lat: 1.3346, lng: 103.8491, acc: 12, stepText: '走路去车站', step: { k: 'walk' } });
  const f = await liveCtx(browser, { geolocation: undefined, permissions: [] });
  const page = await f.newPage();
  await quiet(page);
  await page.clock.install();
  await page.goto(s.viewPath);
  await expect(page.getByTestId('viewer')).toHaveAttribute('data-state', 'walk');
  await page.clock.fastForward(3.5 * 60_000);
  await page.clock.runFor(16_000);
  await expect(page.getByTestId('viewer')).toHaveAttribute('data-state', 'nosignal');
  await expect(page.getByText(/最后位置：.*分钟前/)).toBeVisible();
  const nf = await f.newPage();
  await quiet(nf);
  await nf.goto('/t/AAAAAAAAAAAA');
  await expect(nf.getByTestId('viewer')).toHaveAttribute('data-state', 'invalid');
  await expect(nf.getByRole('heading', { level: 1 })).toHaveText(/找不到/);
  // AC 13 (D-7) on the same share (saves a create: 10 per hour per IP).
  await new Promise((r) => setTimeout(r, 3100));
  const h = { Authorization: `Bearer ${s.ownerToken}` };
  const put = (d: Record<string, unknown>) => ctx.request.put(`/api/share/${s.id}`, { headers: h, data: { updatedAt: Date.now(), ...d } }).then((r) => r.status());
  // Each limit is asserted only if the requests really landed inside its window (host load can stretch them).
  let t = Date.now();
  expect(await put({ status: 'travelling', lat: 1.3346, lng: 103.8491, acc: 10 })).toBe(204);
  const r2 = await put({ status: 'travelling', lat: 1.3346, lng: 103.8491, acc: 10 });
  if (Date.now() - t < 2500) expect(r2, '3 s write limit').toBe(429);
  t = Date.now();
  expect(await put({ status: 'help' }), 'help bypasses the 3 s limit').toBe(204);
  const r4 = await put({ status: 'help' });
  if (Date.now() - t < 800) expect(r4, 'max 1 help write per second').toBe(429);
  await ctx.close();
  await f.close();
});

test(`reg M4 AC 21: expiry (test TTL ${QA_SHARE_TTL_S} s) → "这个链接已经过期了", no marker; later visitor → expired / not found`, async ({ browser }) => {
  test.setTimeout((QA_SHARE_TTL_S + 45) * 1000);
  const ctx = await liveCtx(browser);
  const s = await apiShare(ctx);
  await apiPut(ctx, s, { status: 'travelling', lat: 1.3346, lng: 103.8491, acc: 12 });
  const f = await family(browser, s.viewPath);
  await expect(f.v).toHaveAttribute('data-state', /walk|wait|bus|train/);
  await expect(f.v).toHaveAttribute('data-state', 'expired', { timeout: (QA_SHARE_TTL_S + 20) * 1000 });
  await expect(f.page.getByRole('heading', { level: 1 })).toHaveText('这个链接已经过期了');
  await expect(f.page.locator('#maparea')).toBeHidden();
  const late = await f.ctx.newPage();
  await late.goto(s.viewPath);
  await expect(late.getByTestId('viewer')).toHaveAttribute('data-state', /^(expired|invalid)$/, { timeout: 10_000 });
  await ctx.close();
  await f.ctx.close();
});

test('reg M4 AC 25: 51st viewer of one link sees "看的人太多了，请稍后再试"', async ({ browser }) => {
  test.setTimeout(60_000);
  const ctx = await liveCtx(browser);
  const s = await apiShare(ctx);
  const sockets: WebSocket[] = [];
  for (let i = 0; i < 50; i++) sockets.push(new WebSocket(`ws://127.0.0.1:${QA_WORKER_PORT}/api/share/${s.id}/live`));
  // QA-92: poll instead of a fixed 2.5 s wait. Under host load workerd needs longer to accept 50 sockets
  // (21/50 open after 2.5 s in the rc.2 gate; 3/3 pass alone).
  await expect.poll(() => sockets.filter((w) => w.readyState === 1).length, { message: 'Worker accepted 50 viewers', timeout: 15_000 }).toBe(50);
  const f = await family(browser, s.viewPath);
  await expect(f.page.getByText('看的人太多了')).toBeVisible({ timeout: 10_000 });
  sockets.forEach((w) => w.close());
  await ctx.close();
  await f.ctx.close();
});

for (const [ac, re, why] of [
  ['AC 26 (Should): viewer offers "在地图上打开 / Open in Maps"', /在地图上打开|Open in Maps/, ''],
] as const) {
  test(`reg M4 ${ac}`, async ({ browser }) => {
    // AC 30 notify-me was dropped from M4 with Web Push (Creative M34 review, Director-accepted) → known, flags when built.
    test.fail(why === 'deferred', 'DEFERRED to M5');
    const ctx = await liveCtx(browser);
    const s = await apiShare(ctx);
    await apiPut(ctx, s, { status: 'travelling', lat: 1.3346, lng: 103.8491, acc: 12 });
    const f = await family(browser, s.viewPath);
    await expect(f.v).toHaveAttribute('data-state', /walk|wait|bus|train/);
    expect(await f.page.getByText(re).count(), ac).toBeGreaterThan(0);
    await ctx.close();
    await f.ctx.close();
  });
}

test('reg M4 AC 51: share inputs render as text only; over-long destName refused server-side', async ({ browser }) => {
  const ctx = await liveCtx(browser);
  const evil = '<img src=x onerror="window.__pwn=1">';
  const s = await apiShare(ctx, { destName: evil, senderName: '<b>妈</b>' });
  const f = await family(browser, s.viewPath);
  await apiPut(ctx, s, { status: 'travelling', lat: 1.3346, lng: 103.8491, acc: 12, stepText: '<script>window.__pwn=2</script>' });
  await expect(f.v).toHaveAttribute('data-state', /walk|wait|bus|train/, { timeout: 8000 });
  await expect(f.page.getByRole('heading', { level: 1 })).toContainText('<img');
  expect(await f.page.evaluate(() => (window as unknown as { __pwn?: number }).__pwn)).toBeUndefined();
  expect(await f.page.locator('h1 img, h1 b').count()).toBe(0);
  const long = await ctx.request.post('/api/share', { data: { destName: 'x'.repeat(121), lang: 'zh' } });
  expect(long.status()).toBe(400);
  await ctx.close();
  await f.ctx.close();
});

test('reg M4 AC 10/14/15/18: the viewer follows the share over the live socket — waiting → walk → bus → help → arrived → ended', async ({ browser }) => {
  test.setTimeout(60_000);
  const ctx = await liveCtx(browser);
  const s = await apiShare(ctx);
  const f = await family(browser, s.viewPath);
  await expect(f.v).toHaveAttribute('data-state', 'waiting');
  await apiPut(ctx, s, { status: 'travelling', lat: 1.3346, lng: 103.8491, acc: 12, stepText: '走路去车站', step: { k: 'walk' } });
  await expect(f.v).toHaveAttribute('data-state', 'walk', { timeout: 8000 });
  await apiPut(ctx, s, { status: 'travelling', lat: 1.3346, lng: 103.8491, acc: 12, stepText: '在 139 号巴士上', step: { k: 'bus', svc: '139', stops: 3 } });
  await expect(f.v).toHaveAttribute('data-state', 'bus', { timeout: 8000 });
  await apiPut(ctx, s, { status: 'help', lat: 1.3346, lng: 103.8491, acc: 12 });
  await expect(f.v).toHaveAttribute('data-state', 'help', { timeout: 8000 });
  await apiPut(ctx, s, { status: 'arrived' });
  await expect(f.v).toHaveAttribute('data-state', 'arrived', { timeout: 8000 });
  const del = await ctx.request.delete(`/api/share/${s.id}`, { headers: { Authorization: `Bearer ${s.ownerToken}` } });
  expect(del.status()).toBeLessThan(300);
  await expect(f.v).toHaveAttribute('data-state', /ended/, { timeout: 8000 });
  await ctx.close();
  await f.ctx.close();
});
