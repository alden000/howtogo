/**
 * QA 1.3 engine gate ("Chinese & typo search"): zh place DB aliases, the fuzzy "Did you mean" layer
 * (same-sound / near-sound / look-alike Chinese, English spelling, mixed), exact hits never rewritten, and
 * QA-79 (tenant rows collapse under their building). No new UI: the existing "Did you mean:" list renders
 * the fuzzy hits.
 *
 * As in v121.spec.ts, /api/search bodies come from the REAL Worker handler (handleSearch, bundled for Node)
 * with OneMap mocked (globalThis.fetch: live-shaped rows where listed, else a place of that name; Chinese
 * text finds nothing, as on OneMap). No credentials, no AI key: Anthropic is never called (the stub throws).
 */
import { expect, test, type Page, type Route } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import { setup } from './helpers';

test.use({ serviceWorkers: 'block' });

let postal = 600000;
const row = (b: string) => {
  const p = String(++postal);
  return { SEARCHVAL: b, BUILDING: b, BLK_NO: '1', ROAD_NAME: 'TEST ROAD', ADDRESS: `1 TEST ROAD ${b} SINGAPORE ${p}`, POSTAL: p, LATITUDE: '1.3', LONGITUDE: '103.84' };
};
/** Live-shaped rows (names as the live API returned them on 2026-11-24, see v121.spec.ts). */
const ROWS: Record<string, string[]> = {
  'plaza singapura': ['PLAZA SINGAPURA', 'PLAZA SINGAPURA (CARPARK)', 'DHOBY GHAUT MRT STATION EXIT B'],
  'dhoby ghaut mrt station': ['BLOOD BANK DHOBY GHAUT MRT STATION', 'CITY BALLET ACADEMY DHOBY GHAUT MRT STATION', 'CONVERGE STUDIOS DHOBY GHAUT MRT STATION', 'DAO DAO DHOBY GHAUT MRT STATION', 'DHOBY GHAUT MRT STATION (CC1)', 'DHOBY GHAUT MRT STATION (NE6)', 'DHOBY GHAUT MRT STATION (NS24)', 'DHOBY GHAUT MRT STATION EXIT A', 'DHOBY GHAUT MRT STATION EXIT B', 'INNERSENSE DHOBY GHAUT MRT STATION', 'DHOBY GHAUT GREEN'],
  // a typo OneMap does not know
  tampenis: [],
  'an wei ni ya shan yi yuan': [],
};

type WorkerMod = { handleSearch: (u: URL, env: unknown) => Promise<Response>; resetMemoryCache: () => void };
let mod: WorkerMod | undefined;
async function workerMod(): Promise<WorkerMod> {
  if (mod) return mod;
  const dir = join(__dirname, '..', '.out', 'v13-worker');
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
  await workerMod();
});

type Body = { results: { name: string; via: string }[]; didYouMean: boolean; suggestions?: { zh?: string; en: string; kind: string }[]; assist?: boolean; alias?: { zh?: string; en: string } };
const realFetch = globalThis.fetch;
async function worker(q: string, step1: boolean): Promise<Body> {
  const { handleSearch, resetMemoryCache } = await workerMod();
  resetMemoryCache();
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    if (url.hostname !== 'www.onemap.gov.sg') throw new Error(`unexpected upstream ${url.hostname}`); // never Anthropic
    const sv = url.searchParams.get('searchVal') ?? '';
    const rows = /[㐀-鿿]/.test(sv) ? [] : (ROWS[sv.toLowerCase()] ?? [sv.toUpperCase()]).map(row);
    return new Response(JSON.stringify({ found: rows.length, totalNumPages: 1, pageNum: 1, results: rows }), { headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
  try {
    const env = { TOKEN_KV: { get: async () => null, put: async () => {} } } as never;
    const res = await handleSearch(new URL(`https://api.test/api/search?q=${encodeURIComponent(q)}${step1 ? '&step=1' : ''}`), env);
    return (await res.json()) as Body;
  } finally {
    globalThis.fetch = realFetch;
  }
}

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

const DYM = [
  ['宏茂乔', 'zh', 'Ang Mo Kio MRT Station', 'same_sound'], // owner example (IME homophone)
  ['大八窑', 'zh', 'Toa Payoh MRT Station', 'same_sound'], // owner example
  ['宗央医院', 'zh', 'Singapore General Hospital', 'near_sound'], // zh/z
  ['鸟节路', 'zh', 'Orchard MRT Station', 'lookalike'], // handwriting 乌/鸟
  ['去 KK 医园', 'zh', "KK Women's and Children's Hospital", 'same_sound'], // mixed zh + en
  ['tampenis', 'en', 'Tampines MRT Station', 'spelling'],
] as const;

for (const [q, lang, want, kind] of DYM)
  test(`typo "${q}" (${lang}) → "Did you mean:" ${want} (fuzzy, ${kind}); never Claude, no assist line`, async ({ page }) => {
    const body = await worker(q, true);
    expect(body.didYouMean, JSON.stringify(body)).toBe(true);
    expect(body.assist).toBe(false);
    expect(body.suggestions?.[0]?.kind).toBe(kind);
    expect(body.results.some((r) => r.via === 'fuzzy' && r.name.startsWith(want.replace(/ Station$/, '')))).toBe(true);
    await workerApi(page, lang);
    await page.getByTestId('search-input').fill(q);
    const dym = page.getByTestId('search-didyoumean');
    await expect(dym).toBeVisible();
    await expect(page.locator('.sect h2', { hasText: lang === 'zh' ? '你是不是要找：' : 'Did you mean:' })).toBeVisible();
    await expect(dym).toContainText(want.replace(/ Station$/, ''));
    await expect(page.getByTestId('search-assist')).toHaveCount(0);
  });

for (const [q, want] of [['宏茂桥', 'Ang Mo Kio MRT Station'], ['安微尼亞山醫院', 'Mount Alvernia Hospital'], ['an wei ni ya shan yi yuan', 'Mount Alvernia Hospital']] as const)
  test(`exact hit "${q}" → ${want} as result 0, never a "Did you mean"`, async ({ page }) => {
    const body = await worker(q, true);
    expect(body.didYouMean).toBe(false);
    expect(body.results.some((r) => r.via === 'fuzzy')).toBe(false);
    expect(body.results[0]).toMatchObject({ name: want, via: 'alias' });
    await workerApi(page, 'zh');
    await page.getByTestId('search-input').fill(q);
    await expect(page.getByTestId('search-result-0')).toContainText(want);
    await expect(page.getByTestId('search-didyoumean')).toHaveCount(0);
  });

test('QA-79: Plaza Singapura — Dhoby Ghaut tenant rows collapse below the other hits', async ({ page }) => {
  const body = await worker('Plaza Singapura', true);
  const names = body.results.map((r) => r.name);
  test.info().annotations.push({ type: 'order', description: names.join(' | ') });
  expect(names[0]).toBe('Plaza Singapura');
  // 1.2.1: the carpark was pushed out of the 10 slots by the tenant rows; now it is listed above all of them.
  expect(names).toContain('Plaza Singapura (Carpark)');
  const tenant = (n: string) => /^(Blood Bank|City Ballet Academy|Converge Studios|Dao Dao|Innersense) /.test(n);
  const firstTenant = names.findIndex(tenant);
  expect(names.slice(firstTenant).every(tenant), 'tenants only at the end').toBe(true);
  expect(names.filter((n) => !tenant(n)).length).toBeGreaterThanOrEqual(6);
  await workerApi(page, 'en');
  await page.getByTestId('search-input').fill('Plaza Singapura');
  await expect(page.getByTestId('search-result-0')).toContainText(/^\s*Plaza Singapura/);
  await expect(page.getByTestId('search-result-1')).not.toContainText(/Blood Bank|Dao Dao|Converge|City Ballet|Innersense/);
});

test('nonsense text: no fuzzy suggestion (the assist decides, as before)', async () => {
  const body = await worker('没有这个地方', true);
  expect(body.suggestions).toBeUndefined();
  expect(body.results.some((r) => r.via === 'fuzzy')).toBe(false);
});
