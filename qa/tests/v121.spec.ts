/**
 * QA 1.2.1 gate: search assist wait (10 s), dialect aliases (四马路, area names → "Did you mean"),
 * no alias hijack (Plaza Singapura / SGH / Ang Mo Kio Hub), and the compass / heading cone rewrite.
 *
 * Search: the /api/search bodies are built by the REAL Worker handler (handleSearch, bundled for Node) with
 * OneMap mocked (globalThis.fetch stub: live-shaped rows for the hijack cases, else a place of that name;
 * Chinese text finds nothing, as on OneMap). No OneMap credentials, no AI key: Anthropic is never
 * called. The release build then renders those bodies, so the table, the Worker ranking and the client
 * are checked together.
 * Compass: the release build in demo mode uses the real web compass; deviceorientationabsolute is injected.
 */
import { expect, test, type Page, type Route } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import { boot, startTo } from './m2helpers';
import { setup } from './helpers';

test.use({ serviceWorkers: 'block' });

// ------------------------------------------------------------------ Worker in-process, OneMap mocked
let postal = 500000;
const row = (b: string) => {
  const p = String(++postal);
  return { SEARCHVAL: b, BUILDING: b, BLK_NO: '1', ROAD_NAME: 'TEST ROAD', ADDRESS: `1 TEST ROAD ${b} SINGAPORE ${p}`, POSTAL: p, LATITUDE: '1.3', LONGITUDE: '103.84' };
};
/**
 * Rows shaped like the live OneMap answers (names as the live 1.2.0 API returned them on 2026-11-24): the
 * curated alias term "Dhoby Ghaut MRT Station" brings ≥ 10 tenant rows, which filled all 10 slots in 1.2.0
 * and pushed the mall out ("Plaza Singapura" hijack). OneMap calls Ang Mo Kio Hub "AMK HUB".
 */
const ROWS: Record<string, string[]> = {
  'plaza singapura': ['PLAZA SINGAPURA', 'PLAZA SINGAPURA (CARPARK)', 'DHOBY GHAUT MRT STATION EXIT B'],
  'dhoby ghaut mrt station': ['BLOOD BANK DHOBY GHAUT MRT STATION', 'CITY BALLET ACADEMY DHOBY GHAUT MRT STATION', 'CONVERGE STUDIOS DHOBY GHAUT MRT STATION', 'DAO DAO DHOBY GHAUT MRT STATION', 'DHOBY GHAUT MRT STATION (CC1)', 'DHOBY GHAUT MRT STATION (NE6)', 'DHOBY GHAUT MRT STATION (NS24)', 'DHOBY GHAUT MRT STATION EXIT A', 'DHOBY GHAUT MRT STATION EXIT B', 'INNERSENSE DHOBY GHAUT MRT STATION', 'DHOBY GHAUT GREEN'],
  'ang mo kio hub': ['AMK HUB', 'AMK HUB (CARPARK)', 'COOLKIDZ LEARNING HUB'],
  'singapore general hospital': ['SINGAPORE GENERAL HOSPITAL', 'SINGAPORE GENERAL HOSPITAL (BLK 1)', 'OUTRAM PARK MRT STATION (EW16 / NE3 / TE17)'],
};
/**
 * The Worker search code, bundled for Node by esbuild (the `cloudflare:workers` import is only used for
 * Durable Object classes, stubbed here). Built once per worker process into qa/.out.
 */
type WorkerMod = { handleSearch: (u: URL, env: unknown) => Promise<Response>; resetMemoryCache: () => void };
let mod: WorkerMod | undefined;
async function workerMod(): Promise<WorkerMod> {
  if (mod) return mod;
  const dir = join(__dirname, '..', '.out', 'v121-worker');
  mkdirSync(dir, { recursive: true });
  const out = join(dir, `search-${process.pid}.cjs`);
  await build({
    stdin: { contents: "export { handleSearch } from './api'; export { resetMemoryCache } from './cache';", resolveDir: join(__dirname, '..', '..', 'src', 'worker', 'src'), loader: 'ts' },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: out,
    logLevel: 'error',
    plugins: [{ name: 'cf', setup(b) { b.onResolve({ filter: /^cloudflare:workers$/ }, () => ({ path: 'cf', namespace: 'cf' })); b.onLoad({ filter: /.*/, namespace: 'cf' }, () => ({ contents: 'export class DurableObject {}', loader: 'js' })); } }],
  });
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  mod = require(out) as WorkerMod;
  return mod;
}
test.beforeAll(async () => {
  test.setTimeout(90_000);
  await workerMod(); // first bundle can take seconds; keep it out of the UI waits
});
const oneMapAsked: string[] = [];
const realFetch = globalThis.fetch;
async function worker(q: string, step1: boolean): Promise<Record<string, unknown>> {
  const { handleSearch, resetMemoryCache } = await workerMod();
  resetMemoryCache();
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    if (url.hostname !== 'www.onemap.gov.sg') throw new Error(`unexpected upstream ${url.hostname}`); // never Anthropic
    const sv = url.searchParams.get('searchVal') ?? '';
    oneMapAsked.push(sv);
    // OneMap has English names only: Chinese text finds nothing (as on the live API).
    const rows = /[㐀-鿿]/.test(sv) ? [] : (ROWS[sv.toLowerCase()] ?? [sv.toUpperCase()]).map(row);
    return new Response(JSON.stringify({ found: rows.length, totalNumPages: 1, pageNum: 1, results: rows }), { headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
  try {
    const env = { TOKEN_KV: { get: async () => null, put: async () => {} } } as never;
    const res = await handleSearch(new URL(`https://api.test/api/search?q=${encodeURIComponent(q)}${step1 ? '&step=1' : ''}`), env);
    return (await res.json()) as Record<string, unknown>;
  } finally {
    globalThis.fetch = realFetch;
  }
}

/** Live mode with /api/search answered by the in-process Worker. */
async function workerApi(page: Page, lang: 'zh' | 'en') {
  await page.route('**/api/**', async (r: Route) => {
    const u = new URL(r.request().url());
    if (u.pathname === '/api/health') return r.fulfill({ json: { ok: true, fixtureMode: false } });
    if (u.pathname === '/api/search') return r.fulfill({ json: await worker(u.searchParams.get('q') ?? '', u.searchParams.get('step') === '1') });
    return r.fulfill({ status: 503, json: { error: { code: 'not_configured', message: 'x' } } });
  });
  await setup(page, { lang }, undefined, { clock: false });
  await page.goto('/');
  await page.getByTestId('to-field').click();
  await expect(page.getByTestId('search-input')).toBeVisible();
}

test('四马路 (dialect, lead) → Kwan Im Thong Hood Cho Temple first, Bencoolen below, no Did you mean', async ({ page }) => {
  await workerApi(page, 'zh');
  await page.getByTestId('search-input').fill('四马路');
  await expect(page.getByTestId('search-result-0')).toContainText('Kwan Im Thong Hood Cho Temple');
  await expect(page.getByTestId('search-results')).toContainText('Bencoolen');
  // two terms (temple + Bencoolen MRT fallback) → by design no one-place "means" line (alias.ts display rule)
  await expect(page.getByTestId('search-didyoumean')).toHaveCount(0);
  await expect(page.getByTestId('search-assist')).toHaveCount(0);
});

for (const [q, lang] of [['坡底', 'zh'], ['Tua Poh', 'en']] as const)
  test(`area alias ${q} (${lang}) → "Did you mean:" lists its places`, async ({ page }) => {
    const body = await worker(q, true);
    expect(body.didYouMean).toBe(true);
    await workerApi(page, lang);
    await page.getByTestId('search-input').fill(q);
    const dym = page.getByTestId('search-didyoumean');
    await expect(dym).toBeVisible();
    await expect(page.locator('.sect h2', { hasText: lang === 'zh' ? '你是不是要找：' : 'Did you mean:' })).toBeVisible();
    await expect(dym).toContainText(q === '坡底' ? 'Raffles Place MRT Station' : 'Chinatown MRT Station');
  });

for (const [name, want] of [['Plaza Singapura', 'Plaza Singapura'], ['plaza singapura', 'Plaza Singapura'], ['Singapore General Hospital', 'Singapore General Hospital'], ['Ang Mo Kio Hub', 'AMK Hub']] as const)
  test(`no alias hijack: "${name}" → the OneMap place "${want}" is result 0`, async ({ page }) => {
    const body = (await worker(name, true)) as { results: { name: string; via: string }[] };
    expect(body.results[0], JSON.stringify(body.results.map((r) => `${r.name}/${r.via}`))).toMatchObject({ name: want, via: 'direct' });
    await workerApi(page, 'en');
    await page.getByTestId('search-input').fill(name);
    await expect(page.getByTestId('search-result-0')).toContainText(new RegExp(`^\\s*${want}`));
    test.info().annotations.push({ type: 'order', description: body.results.map((r) => `${r.name}/${r.via}`).join(' | ') });
  });

// ------------------------------------------------------------------ assist wait (6g.2, 1.2.1: 10 s)
async function slowAssist(page: Page, fullMs: number | 'hang') {
  await page.route('**/api/**', async (r: Route) => {
    const u = new URL(r.request().url());
    if (u.pathname === '/api/health') return r.fulfill({ json: { ok: true, fixtureMode: false } });
    if (u.pathname === '/api/search') {
      if (u.searchParams.get('step') === '1') return r.fulfill({ json: { results: [], didYouMean: false, assist: true } });
      if (fullMs === 'hang') return; // never answers
      await new Promise((res) => setTimeout(res, fullMs));
      return r.fulfill({
        json: { results: [{ name: 'Kwan Im Thong Hood Cho Temple', address: '178 Waterloo Street Singapore 187964', postal: '187964', lat: 1.3008, lng: 103.8551, via: 'ai' }], didYouMean: false, guess: 'Kwan Im Thong Hood Cho Temple' },
      });
    }
    return r.fulfill({ status: 503, json: { error: { code: 'not_configured', message: 'x' } } });
  });
  await setup(page, { lang: 'en' }, undefined, { clock: false });
  await page.goto('/');
  await page.getByTestId('to-field').click();
}

test('assist answering at 7 s: "Trying other names…" stays visible meanwhile, then the result shows', async ({ page }) => {
  test.setTimeout(40_000);
  await slowAssist(page, 7000);
  const t0 = Date.now();
  await page.getByTestId('search-input').fill('si ma lu');
  await expect(page.getByTestId('search-assist')).toHaveText('Trying other names for it…');
  for (const at of [3000, 6000]) {
    await page.waitForTimeout(Math.max(0, t0 + at - Date.now()));
    await expect(page.getByTestId('search-assist'), `line at ${at} ms`).toBeVisible();
    await expect(page.getByTestId('search-empty')).toHaveCount(0);
  }
  await expect(page.getByTestId('search-result-0')).toContainText('Kwan Im Thong Hood Cho Temple', { timeout: 6000 });
  await expect(page.getByTestId('search-assist')).toHaveCount(0);
  await expect(page.getByTestId('search-empty')).toHaveCount(0);
  test.info().annotations.push({ type: 'answer-shown-ms', description: String(Date.now() - t0) });
});

test('assist never answers: give-up at ~10 s → the normal empty state, no error words', async ({ page }) => {
  test.setTimeout(40_000);
  await slowAssist(page, 'hang');
  let t0 = 0; // when the full (non step=1) request leaves the page: the 10 s wait starts there
  page.on('request', (q) => {
    if (q.url().includes('/api/search') && !q.url().includes('step=1') && !t0) t0 = Date.now();
  });
  await page.getByTestId('search-input').fill('zzz nowhere');
  await expect.poll(() => t0).toBeGreaterThan(0);
  await expect(page.getByTestId('search-assist')).toBeVisible();
  await page.waitForTimeout(Math.max(0, t0 + 9000 - Date.now()));
  await expect(page.getByTestId('search-assist'), 'still trying at 9 s').toBeVisible();
  await expect(page.getByTestId('search-empty')).toBeVisible({ timeout: 4000 });
  const ms = Date.now() - t0;
  await expect(page.getByTestId('search-assist')).toHaveCount(0);
  test.info().annotations.push({ type: 'give-up-ms', description: String(ms) });
  expect(ms).toBeGreaterThanOrEqual(9500);
  expect(ms).toBeLessThan(12_000);
  await expect(page.locator('body')).not.toContainText(/failed|error/i);
});

// ------------------------------------------------------------------ compass (H5 heading cone)
type MapHook = { cone(): number | null; turns(): number; map: { getBearing(): number } };
const diff = (a: number, b: number) => Math.abs(((((b - a) % 360) + 540) % 360) - 180);

async function toGuide(page: Page) {
  await boot(page);
  await startTo(page, 'tan tock');
  await page.waitForFunction(() => !!(document.querySelector('.guide [data-testid=map]') as unknown as { __howtogoMap?: unknown })?.__howtogoMap);
}
/** A walking fix (speed m/s, GPS course 90° = east) next to the first step start. */
const walkFix = (page: Page, speed: number) =>
  page.evaluate((s) => {
    const w = window as unknown as { __howtogo: any };
    const g = w.__howtogo.store.trip.value.guidance;
    const p = g.fix ?? g.steps[0].start;
    w.__howtogo.platform.fake.emit({ lat: p.lat, lng: p.lng + 0.00002, acc: 6, t: Date.now(), speed: s, heading: 90 });
  }, speed);

test('compass: upright phone (beta 85°) turned 90° → the cone turns at once and points the new way within 300 ms of the turn ending', async ({ page }) => {
  await toGuide(page);
  await walkFix(page, 0);
  const r = await page.evaluate(async () => {
    const hook = (document.querySelector('.guide [data-testid=map]') as unknown as { __howtogoMap: MapHook }).__howtogoMap;
    const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));
    const fire = (alpha: number) => {
      const e = new Event('deviceorientationabsolute');
      Object.assign(e, { absolute: true, alpha, beta: 85, gamma: 0 });
      window.dispatchEvent(e);
    };
    for (let t = 0; t < 600; t += 16) (fire(0), await wait(16)); // held up, facing north
    const north = hook.cone();
    // Turning on the spot: 90° to the east (alpha 0 → 270 ⇒ heading 0 → 90) in 2 s, then hold still.
    const curve: [number, number | null][] = [];
    const t0 = performance.now();
    let firstMove: number | null = null;
    let endAt: number | null = null;
    for (;;) {
      const el = performance.now() - t0;
      const k = Math.min(1, el / 2000);
      fire((360 - 90 * k) % 360);
      await wait(16);
      const c = hook.cone();
      curve.push([Math.round(performance.now() - t0), c === null ? null : Math.round(c)]);
      if (firstMove === null && c !== null && Math.abs(((c + 540) % 360) - 180) >= 3) firstMove = performance.now() - t0;
      if (k >= 1 && endAt === null) endAt = performance.now();
      if (endAt !== null && performance.now() - endAt >= 300) break;
    }
    return { north, end: hook.cone(), firstMove, curve, endMs: Math.round(performance.now() - endAt!) };
  });
  console.log('compass curve', JSON.stringify(r.curve));
  test.info().annotations.push({ type: 'curve', description: JSON.stringify(r.curve) });
  expect(r.north).not.toBeNull();
  expect(diff(r.north!, 0)).toBeLessThanOrEqual(4);
  expect(r.firstMove, 'the cone moves while the phone is still turning').not.toBeNull();
  expect(r.firstMove!).toBeLessThan(500);
  expect(diff(r.end!, 90), `cone ${r.end} ${r.endMs} ms after the turn`).toBeLessThanOrEqual(6);
});

test('compass: upright with sideways roll (α 10, β 90, γ 30 — the owner case) reads the screen-up direction, not 350°', async ({ page }) => {
  await toGuide(page);
  await walkFix(page, 0);
  const cone = await page.evaluate(async () => {
    const hook = (document.querySelector('.guide [data-testid=map]') as unknown as { __howtogoMap: MapHook }).__howtogoMap;
    for (let t = 0; t < 800; t += 16) {
      const e = new Event('deviceorientationabsolute');
      Object.assign(e, { absolute: true, alpha: 10, beta: 90, gamma: 30 });
      window.dispatchEvent(e);
      await new Promise((res) => setTimeout(res, 16));
    }
    return hook.cone();
  });
  test.info().annotations.push({ type: 'cone', description: String(cone) });
  expect(cone).not.toBeNull();
  // The dev log quotes ~320° for this pose; the old (360 − alpha) gave 350°.
  expect(diff(cone!, 350)).toBeGreaterThan(15);
});

test('compass: no absolute events for 2 s → no compass cone (stationary: plain dot)', async ({ page }) => {
  await toGuide(page);
  await walkFix(page, 0);
  const r = await page.evaluate(async () => {
    const hook = (document.querySelector('.guide [data-testid=map]') as unknown as { __howtogoMap: MapHook }).__howtogoMap;
    const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));
    for (let t = 0; t < 400; t += 16) {
      const e = new Event('deviceorientationabsolute');
      Object.assign(e, { absolute: true, alpha: 90, beta: 70, gamma: 0 });
      window.dispatchEvent(e);
      await wait(16);
    }
    const live = hook.cone();
    // only relative events from now on (they must not keep it alive)
    const t0 = performance.now();
    while (performance.now() - t0 < 2600) {
      const e = new Event('deviceorientation');
      Object.assign(e, { absolute: false, alpha: 0, beta: 70, gamma: 0 });
      window.dispatchEvent(e);
      await wait(50);
    }
    return { live, after: hook.cone() };
  });
  expect(diff(r.live!, 270)).toBeLessThanOrEqual(4);
  expect(r.after).toBeNull();
});

test('compass: walking at 2.5 m/s keeps the compass (not the GPS course)', async ({ page }) => {
  await toGuide(page);
  const r = await page.evaluate(async () => {
    const w = window as unknown as { __howtogo: any };
    const hook = (document.querySelector('.guide [data-testid=map]') as unknown as { __howtogoMap: MapHook }).__howtogoMap;
    const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));
    const g = w.__howtogo.store.trip.value.guidance;
    const p = g.fix ?? g.steps[0].start;
    let i = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < 2000) {
      // phone faces 180° (alpha 180), GPS course says east (90°) at a brisk 2.5 m/s
      const e = new Event('deviceorientationabsolute');
      Object.assign(e, { absolute: true, alpha: 180, beta: 75, gamma: 0 });
      window.dispatchEvent(e);
      if (i++ % 30 === 0) w.__howtogo.platform.fake.emit({ lat: p.lat, lng: p.lng + 0.00002 * i, acc: 6, t: Date.now(), speed: 2.5, heading: 90 });
      await wait(16);
    }
    return { cone: hook.cone(), group: w.__howtogo.store.trip.value.guidance.fix?.speed };
  });
  test.info().annotations.push({ type: 'walk', description: JSON.stringify(r) });
  expect(r.cone).not.toBeNull();
  expect(diff(r.cone!, 180), `cone ${r.cone}`).toBeLessThanOrEqual(6);
});
