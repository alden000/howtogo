/**
 * QA-88 regression, ported from the retired 1.x qa/tests/pwa.spec.ts: installability (Chrome's own verdict;
 * Lighthouse 12 has no PWA category), shell precache + offline cold start, and the in-2.0 SW update (build A →
 * build B from qa/.out/dist-b) with the update banner. The cross-version 1.3.0 ⇄ 2.0 drill is migration.spec.ts.
 */
import { test, expect, type Page } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { boot20 } from './h20';
import { logOf } from '../m2helpers';

test('reg PWA AC-3 Chrome installability verdict has no errors; 更多设置 offers the install row', async ({ page }) => {
  await boot20(page, { clock: false, path: '/?mock=1' });
  await page.evaluate(() => navigator.serviceWorker.ready);
  const cdp = await page.context().newCDPSession(page);
  const { installabilityErrors } = (await cdp.send('Page.getInstallabilityErrors')) as { installabilityErrors: { errorId: string }[] };
  const ids = installabilityErrors.map((e) => e.errorId);
  await page.goto('/settings');
  await page.getByTestId('setting-row-more').click();
  await expect(page.getByTestId('install-row')).toBeVisible();
  expect(ids, 'Chrome installability errors').toEqual([]);
});

async function controlled(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}

test('reg PWA AC-2 SW precaches the shell: offline cold start of a NEW tab shows Home + offline notice', async ({ context, page }) => {
  await boot20(page, { clock: false, path: '/?mock=1' });
  await controlled(page);
  const keys = await page.evaluate(async () => {
    const out: string[] = [];
    for (const k of await caches.keys()) if (k.startsWith('shell-')) for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname);
    return out;
  });
  expect(keys).toEqual(expect.arrayContaining(['/', '/manifest.webmanifest']));
  await context.setOffline(true);
  const p2 = await context.newPage();
  await p2.goto('/');
  await expect(p2.getByTestId('home-voice')).toBeVisible();
  await expect(p2.getByTestId('offline-notice')).toBeVisible();
  // A deep path offline also gets the shell (navigation fallback), not a browser error.
  const p3 = await context.newPage();
  await p3.goto('/settings');
  await expect(p3.getByTestId('setting-row-about')).toBeVisible();
  await context.setOffline(false);
});

// ---------- AC 4: two builds ----------
const QA = join(__dirname, '..', '..');
const A = join(QA, '.out/dist');
const B = join(QA, '.out/dist-b');
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };
let root = A;
let server: Server;
// An OS-assigned free port: fixed ports collided with other worktrees' runs on this host (M2 gate).
let PORT = 0;
test.describe('reg PWA AC-4 SW update', () => {
  test.skip(!existsSync(B), 'qa/.out/dist-b missing (run qa/gate.sh)');
  test.beforeAll(async () => {
    server = createServer((req, res) => {
      const p = decodeURIComponent(new URL(req.url!, 'http://x').pathname);
      let f = join(root, p);
      if (!f.startsWith(root) || !existsSync(f) || statSync(f).isDirectory()) f = join(root, 'index.html');
      res.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream', 'cache-control': p === '/sw.js' ? 'no-cache' : 'max-age=0' });
      res.end(readFileSync(f));
    });
    await new Promise<void>((r) => server.listen(0, r));
    PORT = (server.address() as { port: number }).port;
  });
  test.afterAll(() => new Promise<void>((r) => server.close(() => r())));

  test('reg PWA AC-4 next launch after a deploy runs build B; banner → Update → "已更新" toast; no stuck version', async ({ browser }) => {
    root = A;
    const ctx = await browser.newContext({ baseURL: `http://localhost:${PORT}` });
    let page = await ctx.newPage();
    await boot20(page, { clock: false, path: '/?mock=1' });
    await controlled(page);
    const swA = await page.evaluate(async () => (await (await fetch('/sw.js')).text()).match(/shell-(\w+)/)?.[1]);
    root = B; // deploy B
    // Same tab returns to the app: the update is found and offered (F7 banner on Home).
    await page.reload();
    await expect(page.getByTestId('update-banner')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('sw-update').click();
    await expect(page.getByTestId('toast-updated')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('toast-updated')).toContainText('已更新');
    const active = await page.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('shell-')));
    expect(active).toHaveLength(1);
    expect(active[0]).not.toBe(`shell-${swA}`);
    expect(await logOf(page)).toContain('sw:updated');
    await ctx.close();
  });

  test('reg PWA AC-4 closing all tabs and relaunching picks up build B without user action', async ({ browser }) => {
    root = A;
    const ctx = await browser.newContext({ baseURL: `http://localhost:${PORT}` });
    let page = await ctx.newPage();
    await boot20(page, { clock: false, path: '/?mock=1' });
    await controlled(page);
    const jsA = await page.evaluate(() => [...document.scripts].map((s) => s.src).find((s) => /index-/.test(s)));
    root = B;
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.update());
    await page.waitForTimeout(1500);
    await page.close();
    page = await ctx.newPage();
    await page.goto('/');
    await page.close(); // the first launch may still be served by A while B waits; the next launch must be B
    page = await ctx.newPage();
    await page.goto('/');
    const jsNow = await page.evaluate(() => [...document.scripts].map((s) => s.src).find((s) => /index-/.test(s)));
    expect(jsNow).not.toBe(jsA);
    await ctx.close();
  });
});
