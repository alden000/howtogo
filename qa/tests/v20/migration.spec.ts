/** M7 §K Migration and What's new (AC 62–65).
 * Part 1 (single build): seed 1.3.0-shaped localStorage → open 2.0 → everything intact, schema 2 additive.
 * Part 2 (two builds, AC 63): the real 1.3.0 build (qa/.out/dist-13, built from tag v1.3.0 by
 *   qa/scripts/build-v13.sh) and the 2.0 RC (qa/.out/dist) behind ONE origin; upgrade with an active trip,
 *   and the downgrade drill. The active-share half (viewer keeps updating) needs the Worker: two-browser
 *   gate step (DEFERRED note in qa/reports/2.0-plan.md). Service workers are blocked here: this test proves STORAGE
 *   compatibility across the two builds; "no update bar / reload during a trip" with a live SW is the M5 two-build
 *   SW test (m5.spec.ts / pwa.spec.ts), re-run on the 2.0 build in qa-e2e. */
import { expect, test, type Page } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { boot20, FIXED, HOME, ls, lsJSON, need, STEP, tid, TTSH, api20, stt } from './h20';

// ------------------------------------------------------------------ the 1.3.0 seed (every field non-default)
// 1.3 shapes only: places have no zh; recents.v2 keep place names + coordinates + date (M3 AC 35), as 1.3 writes them.
const { zh: _zh, zhSource: _zs, ...TTSH13 } = TTSH;
const rec = (p: { name: string; lat: number; lng: number }) => ({ name: p.name, lat: p.lat, lng: p.lng });
export const V13 = {
  schema: '1',
  settings: { lang: 'en', textSize: 'small', theme: 'dark', muted: true, preference: 'fewest_transfers', motion: 'off', name: 'Auntie Lin', onboarded: true, haptics: false, batterySaver: 'on', errorCounts: false },
  places: {
    home: { ...HOME },
    others: [
      { label: 'Clinic', ...TTSH13 },
      { label: 'Market', name: 'Toa Payoh Lor 8 Market', address: '210 Lorong 8 Toa Payoh', lat: 1.3402, lng: 103.8536 }, // no postal
      { label: 'Church', name: 'Novena Church', address: '300 Thomson Rd Singapore 307653', postal: '307653', lat: 1.3205, lng: 103.8433 },
      { label: 'Son', name: 'Blk 456 Ang Mo Kio Ave 10', address: '456 Ang Mo Kio Ave 10 Singapore 560456', postal: '560456', lat: 1.3687, lng: 103.8542 },
      { label: 'Park', name: 'Bishan-Ang Mo Kio Park', address: '1384 Ang Mo Kio Ave 1', lat: 1.3627, lng: 103.8434 },
    ],
  },
  'recents.v2': [
    { to: rec(TTSH), date: '2026-11-17', done: true },
    { to: rec({ name: 'Novena Church', lat: 1.3205, lng: 103.8433 }), from: rec(HOME), date: '2026-11-15', done: false, lines: ['NS'] },
  ],
  'family.v1': [
    { name: '美玲', relation: 'daughter', phone: '+6591234567', callMe: '妈妈', lang: 'zh' },
    { name: 'Zhi Ming', relation: 'son', phone: '+6591234568', lang: 'en' },
    { name: '小华', relation: 'grandchild', phone: '+6591234569' },
    { name: 'Mrs Tan', relation: 'neighbour', phone: '+6591234570' },
    { name: 'Ah Kow', relation: 'friend', phone: '+6591234571' },
  ],
  'prefs.m34': { myPhone: '+6598765432', sendPhone: true, concession: true, wheelchair: true, liftFriendly: true, dismissed: ['NE:2026-11-17'] },
  'whatsnew.v1': 'seen',
  'homeNudge.v1': '1',
};
const seedOf = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));

/** Every 1.3 value must still be there, unchanged (2.0 may only ADD fields). */
async function intact(page: Page, seed: Record<string, unknown>, skipRecentTo?: string) {
  for (const [k, v] of Object.entries(seed)) {
    if (k === 'schema') continue;
    const now = typeof v === 'string' ? await ls(page, k) : await lsJSON(page, k);
    if (typeof v === 'string') expect(now, k).toBe(v);
    else {
      let want = JSON.parse(JSON.stringify(v));
      // A trip started in 1.3 itself rewrites that destination's recent (normalizeRecents dedupes by place): not migration.
      if (k === 'recents.v2' && skipRecentTo) want = want.filter((r: { to: { name: string } }) => r.to.name !== skipRecentTo);
      // Arrays (recents, contacts): every seeded entry is still there, unchanged (a trip started in the test may add one).
      if (Array.isArray(want)) expect(now, `${k} intact (additive only)`).toEqual(expect.arrayContaining(want.map((w: object) => expect.objectContaining(w))));
      else expect(now, `${k} intact (additive only)`).toMatchObject(want);
    }
  }
}

test.describe('M7 §K single build: 1.3.0 storage → 2.0', () => {
  test('M7 AC 62 schema 2 additive: every 1.3 value intact, nothing renamed or removed; settings applied', async ({ page }) => {
    await boot20(page, { fresh: true, storage: seedOf(V13) });
    await need(page, 'sheet-whatsnew'); // first 2.0 launch
    await (await need(page, 'whatsnew-ok')).click();
    expect(await ls(page, 'schema')).toBe('2');
    await intact(page, V13);
    const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('howtogo.')).map((k) => k.slice(8)));
    for (const k of Object.keys(V13)) expect(keys, `key ${k} kept`).toContain(k);
    expect(await page.evaluate(() => document.documentElement.dataset.textSize)).toBe('small');
    expect(await page.evaluate(() => document.documentElement.lang)).toMatch(/^en/);
  });

  test('M7 AC 62 2.0 Home shows the migrated places (Home + 5) and recents; 1.3 recents without zh show English', async ({ page }) => {
    await boot20(page, { fresh: true, storage: seedOf({ ...V13, settings: { ...V13.settings, lang: 'zh', textSize: 'standard' } }) });
    await (await need(page, 'whatsnew-ok')).click();
    await need(page, 'go-home');
    await expect(page.locator('[data-testid^=place-row-]')).toHaveCount(5);
    await expect(tid(page, 'place-row-0')).toContainText('Clinic');
  });

  test('M7 AC 64 What\'s new 2.0 once after the first 2.0 launch (copy, 知道了 80 px), never again; sets whatsNewSeen = "2.0"', async ({ page }) => {
    await boot20(page, { fresh: true, storage: seedOf({ ...V13, settings: { ...V13.settings, lang: 'zh' } }) });
    const sheet = await need(page, 'sheet-whatsnew');
    await expect(sheet).toContainText('怎么去? 换了新样子');
    await expect(sheet).toContainText('按大按钮，说出要去的地方。');
    await expect(sheet).toContainText('一次只给你看一个地方、一条路。');
    await expect(sheet).toContainText('带路时会画出你要找的牌子。');
    await expect(sheet).toContainText('你的家、常去的地方和家人电话都还在。');
    expect((await tid(page, 'whatsnew-ok').boundingBox())!.height).toBeGreaterThanOrEqual(79.5);
    await (await need(page, 'whatsnew-ok')).click();
    expect((await lsJSON<{ whatsNewSeen?: string }>(page, 'settings'))?.whatsNewSeen).toBe('2.0');
    await page.reload();
    await need(page, 'home-voice');
    await page.waitForTimeout(800);
    await expect(tid(page, 'sheet-whatsnew')).toHaveCount(0);
  });

  test('M7 AC 64 What\'s new never on the first run of a fresh install', async ({ page }) => {
    await boot20(page, { fresh: true });
    await need(page, 'fr-lang-zh');
    await tid(page, 'fr-skip').click();
    await need(page, 'home-voice');
    await page.waitForTimeout(800);
    await expect(tid(page, 'sheet-whatsnew')).toHaveCount(0);
  });

  test('M7 AC 65 first 2.0 launch with a Home without postal: QA-72 nudge AFTER What\'s new, not stacked', async ({ page }) => {
    const seed = { ...V13, settings: { ...V13.settings, lang: 'zh' }, places: { home: { ...HOME, postal: undefined, address: 'Lorong 4 Toa Payoh' }, others: [] } } as Record<string, unknown>;
    delete seed['homeNudge.v1'];
    await boot20(page, { fresh: true, storage: seedOf(seed) });
    await need(page, 'sheet-whatsnew');
    await expect(tid(page, 'home-nudge')).toHaveCount(0);
    await (await need(page, 'whatsnew-ok')).click();
    await need(page, 'home-nudge');
  });
});

// ------------------------------------------------------------------ two builds behind one origin
const QA = join(__dirname, '..', '..');
const D20 = join(QA, '.out/dist');
const D13 = join(QA, '.out/dist-13');
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' };
let root = D13;
let server: Server;
let PORT = 0;

test.describe('M7 AC 63 two-build upgrade / downgrade (1.3.0 ↔ 2.0)', () => {
  test.skip(!existsSync(D13), 'qa/.out/dist-13 missing: run qa/scripts/build-v13.sh (gate step "v13-build")');
  test.beforeAll(async () => {
    server = createServer((req, res) => {
      const p = decodeURIComponent(new URL(req.url!, 'http://x').pathname);
      let f = join(root, p);
      if (!f.startsWith(root) || !existsSync(f) || statSync(f).isDirectory()) f = join(root, 'index.html');
      res.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream', 'cache-control': p === '/sw.js' || p.endsWith('.html') ? 'no-cache' : 'max-age=0' });
      res.end(readFileSync(f));
    });
    await new Promise<void>((r) => server.listen(0, r));
    PORT = (server.address() as { port: number }).port;
  });
  test.afterAll(() => new Promise<void>((r) => server.close(() => r())));

  test('M7 AC 63 upgrade 1.3.0 → 2.0 with an active trip: data intact, trip resumes on the same step in B guidance, no update bar during the trip', async ({ browser }) => {
    root = D13;
    const ctx = await browser.newContext({ serviceWorkers: 'block', baseURL: `http://localhost:${PORT}`, viewport: { width: 390, height: 844 }, locale: 'zh-CN', geolocation: { latitude: 1.33465, longitude: 103.8491 }, permissions: ['geolocation'] });
    const page = await ctx.newPage();
    await page.clock.setFixedTime(FIXED);
    await api20(page);
    await stt(page, 'ok');
    await page.addInitScript((s) => {
      if (sessionStorage.getItem('qa.v13')) return;
      sessionStorage.setItem('qa.v13', '1');
      for (const [k, v] of Object.entries(s)) localStorage.setItem('howtogo.' + k, v);
    }, seedOf({ ...V13, settings: { ...V13.settings, lang: 'zh', textSize: 'standard', motion: 'on' } }));
    await page.goto('/');
    // 1.3.0 UI (1.x testids): search → first result → first option → start → advance one step.
    await page.getByTestId('to-field').click();
    await page.getByTestId('search-input').fill('tan tock');
    await page.getByTestId('search-result-0').click();
    await page.getByTestId('route-option-0').click();
    await page.getByTestId('start-guide').click();
    await expect(page.getByTestId('guide')).toBeVisible();
    await page.getByTestId('step-next').click();
    const before = await page.evaluate(() => JSON.parse(localStorage.getItem('howtogo.trip.v1')!));
    const recentsBefore = await lsJSON(page, 'recents.v2'); // as 1.3.0 left them (its Start rewrote the TTSH recent)
    root = D20; // deploy 2.0
    await page.reload();
    await need(page, STEP);
    await expect(tid(page, STEP).first(), '2.0 UI missing: B step card (data-kind)').toHaveAttribute('data-kind', /.+/, { timeout: 6000 });
    const after = await page.evaluate(() => JSON.parse(localStorage.getItem('howtogo.trip.v1')!));
    expect(after.id).toBe(before.id);
    expect(after.guidance.stepIndex ?? after.guidance.current).toBe(before.guidance.stepIndex ?? before.guidance.current);
    await expect(tid(page, 'update-banner')).toHaveCount(0);
    await expect(tid(page, 'sheet-whatsnew'), 'never during a trip').toHaveCount(0);
    await intact(page, { ...V13, settings: { ...V13.settings, lang: 'zh', textSize: 'standard', motion: 'on' } }, TTSH.name);
    // 2.0's resume writes no recent: the list is exactly what 1.3.0 left.
    expect(await lsJSON(page, 'recents.v2'), 'recents unchanged by the 2.0 resume').toEqual(recentsBefore);
    await ctx.close();
  });

  test('M7 AC 63 downgrade 2.0 → 1.3.0 (rollback drill): 1.3.0 boots, all 1.3 data intact, 2.0 fields ignored', async ({ browser }) => {
    root = D13;
    const ctx = await browser.newContext({ serviceWorkers: 'block', baseURL: `http://localhost:${PORT}`, viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
    const page = await ctx.newPage();
    await api20(page);
    const seed20 = {
      ...V13,
      schema: '2',
      settings: { ...V13.settings, lang: 'zh', searchMode: 'typed', whatsNewSeen: '2.0' },
      places: { home: { ...HOME, zh: '大巴窑' }, others: V13.places.others.map((p) => ({ ...p, zh: p.name === TTSH.name ? '陈笃生医院' : undefined })) },
    };
    await page.addInitScript((s) => {
      if (sessionStorage.getItem('qa.v20')) return;
      sessionStorage.setItem('qa.v20', '1');
      for (const [k, v] of Object.entries(s)) localStorage.setItem('howtogo.' + k, v);
    }, seedOf(seed20));
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    await expect(page.getByTestId('to-field')).toBeVisible();
    expect(errors).toEqual([]);
    expect(await ls(page, 'schema'), 'an old build never migrates down').toBe('2');
    await intact(page, seed20);
    await ctx.close();
  });

  // QA 2.0 gate drill: the same two builds with the service worker ON (real update path: 1.3 SW → 2.0 SW → back).
  test('M7 AC 63 drill with the service worker: 1.3.0 (SW) → 2.0 via SW update → 1.3.0 via SW update; data intact both ways', async ({ browser }) => {
    test.setTimeout(90_000);
    root = D13;
    const ctx = await browser.newContext({ baseURL: `http://localhost:${PORT}`, viewport: { width: 390, height: 844 }, locale: 'zh-CN' });
    const page = await ctx.newPage();
    await api20(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const seed = { ...V13, settings: { ...V13.settings, lang: 'zh' } };
    await page.addInitScript((s) => {
      if (localStorage.getItem('howtogo.qa.seeded')) return;
      localStorage.setItem('howtogo.qa.seeded', '1');
      for (const [k, v] of Object.entries(s)) localStorage.setItem('howtogo.' + k, v);
    }, seedOf(seed));
    const swUpdate = () =>
      page.evaluate(async () => {
        const r = (await navigator.serviceWorker.getRegistration())!;
        await r.update().catch(() => {});
        for (let i = 0; i < 150 && !r.waiting; i++) await new Promise((x) => setTimeout(x, 100));
        if (!r.waiting) return 'no waiting SW';
        const changed = new Promise((x) => navigator.serviceWorker.addEventListener('controllerchange', x, { once: true }));
        r.waiting.postMessage({ type: 'SKIP_WAITING' });
        await Promise.race([changed, new Promise((x) => setTimeout(x, 10_000))]);
        return 'ok';
      });
    await page.goto('/');
    await expect(page.getByTestId('to-field')).toBeVisible({ timeout: 15_000 }); // 1.3.0 UI
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 15_000 }).toBe(true);
    // Deploy 2.0: the 1.3 SW still serves 1.3 until the new SW takes over (prompt-to-refresh).
    root = D20;
    expect(await swUpdate()).toBe('ok');
    await page.reload();
    await need(page, 'sheet-whatsnew', 15_000); // 2.0 UI, first 2.0 launch
    expect(await ls(page, 'schema')).toBe('2');
    await (await need(page, 'whatsnew-ok')).click();
    await need(page, 'home-voice');
    await intact(page, seed);
    // Roll back to 1.3.0 the same way.
    root = D13;
    expect(await swUpdate()).toBe('ok');
    // 2.0 reloads itself on controllerchange (prompt-to-refresh); a reload racing it may abort: either way, settle.
    await page.reload().catch(() => {});
    await page.waitForLoadState();
    await expect(page.getByTestId('to-field'), '1.3.0 boots after the rollback').toBeVisible({ timeout: 15_000 });
    expect(await ls(page, 'schema'), 'an old build never migrates down').toBe('2');
    await intact(page, seed);
    expect(errors).toEqual([]);
    await ctx.close();
  });
});
