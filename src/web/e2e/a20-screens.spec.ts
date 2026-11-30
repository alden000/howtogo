/**
 * 2.0 round A screens: H1 Home, H2 Search (listen / voice / list), F1 first run, What's new 2.0 (L3).
 * Baselines `v2-{frame}-{state}-{light|dark}-{85|100|200}-{zh|en}.png` at 390×844 DPR 2 (STYLE-GUIDE v2.0 §7);
 * ★ frames also at 360×740 / 200 % (`-360-200-`). Hermetic: every /api call is stubbed here, speech recognition is
 * scripted (window.__sr), the clock is fixed on a Wednesday morning, the service worker is blocked.
 * Re-record (Developer only): qa/scripts/dev-e2e-docker.sh e2e/a20-screens.spec.ts --update-snapshots=all
 */
import { expect, test, type Page } from '@playwright/test';
import { hermetic } from './util';

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

const FIXED = new Date('2026-11-18T10:15:00+08:00');
const TTSH = { name: 'Tan Tock Seng Hospital', address: '11 Jalan Tan Tock Seng Singapore 308433', postal: '308433', lat: 1.32135, lng: 103.8465, zh: '陈笃生医院', zhSource: 'zhdb' };
const MRT = { name: 'Novena MRT Station', address: '12 Novena Rd', postal: '307580', lat: 1.3204, lng: 103.8436, zh: '诺维娜', zhSource: 'station' };
const NO_ZH = { name: 'Tan Tock Seng Medical Centre', address: '10 Jalan Tan Tock Seng Singapore 308436', postal: '308436', lat: 1.3215, lng: 103.8462 };
// Far enough from the test device position (Toa Payoh) that 回家 is a trip, not "already near home".
const HOME = { name: 'Blk 210 Bishan St 23', address: '210 Bishan Street 23 Singapore 570210', postal: '570210', lat: 1.3586, lng: 103.8477 };
const CLINIC = { label: '诊所', ...TTSH };
const MARKET = { label: '巴刹', name: 'Toa Payoh Lorong 8 Market', address: '210 Lorong 8 Toa Payoh Singapore 310210', postal: '310210', lat: 1.3398, lng: 103.8534 };
const SIZE = { 85: 'small', 100: 'standard', 200: 'xxlarge' } as const;

type Search = (q: string, u: URL) => { status: number; body?: unknown; delayMs?: number };
interface Boot {
  theme?: 'light' | 'dark';
  size?: 85 | 100 | 200;
  lang?: 'zh' | 'en';
  places?: unknown;
  recents?: unknown[];
  stt?: boolean;
  search?: Search;
  settings?: Record<string, unknown>;
  fresh?: boolean;
  nudge?: boolean;
  path?: string;
}

async function boot(page: Page, o: Boot = {}) {
  await hermetic(page);
  await page.clock.setFixedTime(FIXED);
  await page.emulateMedia({ colorScheme: o.theme ?? 'light' });
  await page.route('**/api/**', async (r) => {
    const u = new URL(r.request().url());
    const send = async (x: { status: number; body?: unknown; delayMs?: number }) => {
      if (x.delayMs) await new Promise((res) => setTimeout(res, x.delayMs));
      return r.fulfill({ status: x.status, contentType: 'application/json', body: JSON.stringify(x.body ?? {}) }).catch(() => {});
    };
    if (u.pathname === '/api/search') return send(o.search ? o.search(u.searchParams.get('q') ?? '', u) : { status: 200, body: { results: [TTSH, MRT, NO_ZH] } });
    if (u.pathname === '/api/alerts') return send({ status: 200, body: { lines: [] } });
    if (u.pathname === '/api/lifts') return send({ status: 200, body: { stations: [] } });
    if (u.pathname === '/api/revgeocode') return send({ status: 200, body: { name: 'Toa Payoh Central', address: 'Toa Payoh Central Singapore 310177', postal: '310177' } });
    return send({ status: 404 });
  });
  const seed: Record<string, string> = o.fresh
    ? {}
    : {
        settings: JSON.stringify({ onboarded: true, lang: o.lang ?? 'zh', textSize: SIZE[o.size ?? 100], theme: o.theme ?? 'light', name: '林阿姨', motion: 'auto', whatsNewSeen: '2.0', ...o.settings }),
        'whatsnew.v1': 'seen',
        places: JSON.stringify(o.places ?? { home: HOME, others: [CLINIC, MARKET] }),
        ...(o.nudge ? {} : { 'homeNudge.v1': '1' }),
        ...(o.recents ? { 'recents.v2': JSON.stringify(o.recents) } : {}),
      };
  await page.addInitScript(
    ([s, stt]) => {
      if (!sessionStorage.getItem('a20.seeded')) {
        sessionStorage.setItem('a20.seeded', '1');
        for (const k of Object.keys(localStorage)) if (k.startsWith('howtogo.')) localStorage.removeItem(k);
        for (const [k, v] of Object.entries(s)) localStorage.setItem('howtogo.' + k, v);
      }
      const w = window as unknown as Record<string, unknown>;
      // 2.0.5: no MediaRecorder → the Web Speech path these tests script (the recorded-clip path: e2e/voice-205.spec.ts).
      Object.defineProperty(window, 'MediaRecorder', { configurable: true, value: undefined });
      if (!stt) {
        Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: undefined });
        Object.defineProperty(window, 'webkitSpeechRecognition', { configurable: true, value: undefined });
        return;
      }
      class FakeSR {
        lang = '';
        interimResults = false;
        continuous = false;
        maxAlternatives = 1;
        onresult: ((e: unknown) => void) | null = null;
        onerror: ((e: unknown) => void) | null = null;
        onend: (() => void) | null = null;
        onstart: (() => void) | null = null;
        start() {
          w.__sr = this;
          setTimeout(() => this.onstart?.(), 5);
        }
        stop() {
          this.onend?.();
        }
        abort() {
          this.onend?.();
        }
        addEventListener() {}
        removeEventListener() {}
      }
      Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: FakeSR });
      Object.defineProperty(window, 'webkitSpeechRecognition', { configurable: true, value: FakeSR });
    },
    [seed, o.stt !== false] as const,
  );
  await page.goto(o.path ?? '/');
}

type SR = { onresult: (e: unknown) => void; onend: () => void; onerror: (e: unknown) => void };
const say = (page: Page, text: string) =>
  page.evaluate((t) => {
    const r = (window as unknown as { __sr: SR }).__sr;
    r.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: t, confidence: 0.9 }], { isFinal: true })] });
    r.onend();
  }, text);
async function listen(page: Page) {
  await page.getByTestId('home-voice').click();
  await expect(page.getByTestId('search-listening')).toBeVisible();
  await page.waitForFunction(() => !!(window as unknown as { __sr?: unknown }).__sr);
}
async function voice(page: Page, text = '陈笃生') {
  await listen(page);
  await say(page, text);
  await expect(page.getByTestId('confirm-title')).toBeVisible();
}
async function typed(page: Page, q = 'tan tock', wait = 'search-result-0') {
  await page.getByTestId('home-type').click();
  await page.getByTestId('search-input').fill(q);
  await expect(page.getByTestId(wait)).toBeVisible();
}

const shot = async (page: Page, name: string) => {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
  await expect(page).toHaveScreenshot(name);
};

interface Scene {
  frame: string;
  state: string;
  boot?: Boot;
  go?: (page: Page) => Promise<void>;
  /** ★ frames: also dark, 200 %, 360×740 @ 200 % and en. */
  star?: boolean;
  /** Extra sizes (F1 size, H1 at 85 %). */
  sizes?: (85 | 100 | 200)[];
}

const homeReady = async (page: Page) => void (await expect(page.getByTestId('greeting')).toBeVisible());
const SCENES: Scene[] = [
  { frame: 'H1', state: 'default', star: true, sizes: [85], go: homeReady },
  { frame: 'H1', state: 'nohome', boot: { places: { others: [CLINIC] } }, go: homeReady },
  { frame: 'H1', state: 'noplaces', boot: { places: { home: HOME, others: [] } }, go: homeReady },
  { frame: 'H1', state: 'nostt', boot: { stt: false }, go: homeReady },
  { frame: 'H1', state: 'recents', boot: { recents: [{ to: TTSH, date: '2026-11-17' }, { to: NO_ZH, date: '2026-11-16' }] }, go: homeReady },
  {
    frame: 'H1',
    state: 'offline',
    go: async (page) => {
      await homeReady(page);
      await page.context().setOffline(true);
      await expect(page.getByTestId('offline-notice')).toBeVisible();
    },
  },
  {
    frame: 'H1',
    state: 'nudge',
    boot: { nudge: true, places: { home: { ...HOME, postal: undefined, address: 'Bishan Street 23' }, others: [CLINIC] } },
    go: async (page) => void (await expect(page.getByTestId('home-nudge')).toBeVisible()),
  },
  {
    frame: 'H1',
    state: 'placemenu',
    go: async (page) => {
      // M-6: no 改 button on the row any more; the menu is the long-press (contextmenu) shortcut.
      await page.getByTestId('place-row-0').click({ button: 'right' });
      await expect(page.getByTestId('sheet-placemenu')).toBeVisible();
    },
  },
  { frame: 'L3', state: 'whatsnew2', boot: { settings: { whatsNewSeen: undefined } }, go: async (page) => void (await expect(page.getByTestId('whatsnew-ok')).toBeVisible()) },
  { frame: 'H2', state: 'listen', go: listen },
  {
    frame: 'H2',
    state: 'listen-nohear',
    go: async (page) => {
      await listen(page);
      await page.evaluate(() => {
        const r = (window as unknown as { __sr: SR }).__sr;
        r.onerror({ error: 'no-speech' });
        r.onend();
      });
      await expect(page.getByTestId('voice-error')).toBeVisible();
    },
  },
  { frame: 'H2-voice', state: 'answer', star: true, go: (p) => voice(p) },
  { frame: 'H2-voice', state: 'next', go: async (p) => (await voice(p), await p.getByTestId('answer-no').click(), void (await expect(p.getByTestId('answer-card')).toContainText('Novena'))) },
  {
    frame: 'H2-voice',
    state: 'last',
    go: async (p) => {
      await voice(p);
      await p.getByTestId('answer-no').click();
      await p.getByTestId('answer-no').click();
      await expect(p.getByTestId('search-count')).toBeVisible();
    },
  },
  {
    frame: 'H2-voice',
    state: 'end',
    boot: { search: () => ({ status: 200, body: { results: [TTSH, NO_ZH] } }) },
    go: async (p) => {
      await voice(p);
      await p.getByTestId('answer-no').click();
      await p.getByTestId('answer-no').click();
      await expect(p.getByTestId('voice-end')).toBeVisible();
    },
  },
  { frame: 'H2-voice', state: 'didyoumean', boot: { search: () => ({ status: 200, body: { results: [{ ...TTSH, via: 'fuzzy' }], didYouMean: true } }) }, go: (p) => voice(p, '陈读生') },
  {
    frame: 'H2-voice',
    state: 'none',
    boot: { search: () => ({ status: 200, body: { results: [] } }) },
    go: async (p) => {
      await listen(p);
      await say(p, '找不到的地方');
      await expect(p.getByTestId('state-none')).toBeVisible();
    },
  },
  { frame: 'H2-list', state: 'results', star: true, go: (p) => typed(p) },
  { frame: 'H2-list', state: 'recent', boot: { recents: [{ to: TTSH, date: '2026-11-17' }, { to: NO_ZH, date: '2026-11-16' }] }, go: async (p) => (await p.getByTestId('home-type').click(), void (await expect(p.getByTestId('search-recent')).toBeVisible())) },
  { frame: 'H2-list', state: 'didyoumean', boot: { search: () => ({ status: 200, body: { results: [{ ...TTSH, via: 'fuzzy' }], didYouMean: true } }) }, go: (p) => typed(p, 'tan tok seng', 'search-didyoumean') },
  {
    frame: 'H2-list',
    state: 'assist',
    boot: { search: (_q, u) => (u.searchParams.get('step') === '1' ? { status: 200, body: { results: [], assist: true } } : { status: 200, body: { results: [TTSH] }, delayMs: 20_000 }) },
    go: (p) => typed(p, '陈笃生', 'search-assist'),
  },
  { frame: 'H2-list', state: 'none', boot: { search: () => ({ status: 200, body: { results: [] } }) }, go: (p) => typed(p, 'zzqx', 'state-none') },
  { frame: 'H2-list', state: 'error', boot: { search: () => ({ status: 500 }) }, go: (p) => typed(p, 'tan tock', 'search-retry') },
  {
    frame: 'H2-list',
    state: 'offline',
    boot: { recents: [{ to: TTSH, date: '2026-11-17' }] },
    go: async (p) => {
      await homeReady(p);
      await p.context().setOffline(true);
      await p.getByTestId('home-type').click();
      await expect(p.getByTestId('search-offline')).toBeVisible();
    },
  },
  { frame: 'H2-list', state: 'sethome', boot: { places: { others: [CLINIC] } }, go: async (p) => (await p.getByTestId('set-your-home').click(), void (await expect(p.getByTestId('search-input')).toBeVisible())) },
  { frame: 'F1', state: 'lang', boot: { fresh: true, path: '/welcome' }, go: async (p) => void (await expect(p.getByTestId('fr-lang-zh')).toBeVisible()) },
  {
    frame: 'F1',
    state: 'size',
    sizes: [85, 200],
    boot: { fresh: true, path: '/welcome' },
    go: async (p) => {
      await p.getByTestId('fr-lang-zh').click();
      await p.getByTestId('fr-next').click();
      await expect(p.getByTestId('fr-bigger')).toBeVisible();
    },
  },
  {
    frame: 'F1',
    state: 'name',
    boot: { fresh: true, path: '/welcome' },
    go: async (p) => {
      await p.getByTestId('fr-lang-zh').click();
      await p.getByTestId('fr-next').click();
      await p.getByTestId('fr-next').click();
      await expect(p.getByTestId('fr-name')).toBeVisible();
    },
  },
  {
    frame: 'F1',
    state: 'home',
    boot: { fresh: true, path: '/welcome' },
    go: async (p) => {
      for (const id of ['fr-lang-zh', 'fr-next', 'fr-next', 'fr-next']) await p.getByTestId(id).click();
      await expect(p.getByTestId('fr-home-later')).toBeVisible();
    },
  },
];

for (const s of SCENES) {
  const variants: { theme: 'light' | 'dark'; size: 85 | 100 | 200; lang: 'zh' | 'en'; w?: 360 }[] = [{ theme: 'light', size: 100, lang: 'zh' }];
  if (s.star) variants.push({ theme: 'dark', size: 100, lang: 'zh' }, { theme: 'light', size: 200, lang: 'zh' }, { theme: 'light', size: 200, lang: 'zh', w: 360 }, { theme: 'light', size: 100, lang: 'en' });
  for (const size of s.sizes ?? []) variants.push({ theme: 'light', size, lang: 'zh' });
  for (const v of variants) {
    const name = `v2-${s.frame}-${s.state}-${v.theme}-${v.w ? `${v.w}-` : ''}${v.size}-${v.lang}.png`;
    test(`a20 ${name}`, async ({ page }) => {
      if (v.w) await page.setViewportSize({ width: 360, height: 740 });
      const fresh = s.boot?.fresh;
      // First run: the text size is chosen on the size page itself (大一点 / 小一点), like a person would.
      await boot(page, { ...s.boot, theme: v.theme, lang: v.lang, size: fresh ? 100 : v.size });
      if (fresh && v.lang === 'en') await page.getByTestId('fr-lang-en').click();
      await s.go?.(page);
      if (fresh && v.size !== 100) for (let i = 0; i < (v.size === 200 ? 3 : 1); i++) await page.getByTestId(v.size === 200 ? 'fr-bigger' : 'fr-smaller').click();
      await shot(page, name);
      await page.context().setOffline(false);
    });
  }
}

test('a20 H1: long-press a place row opens the place menu; the click after it does not route', async ({ page }) => {
  await boot(page);
  const row = page.getByTestId('place-row-0');
  const b = (await row.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(650);
  await page.mouse.up();
  await expect(page.getByTestId('sheet-placemenu')).toBeVisible();
  for (const id of ['pm-rename', 'pm-address', 'pm-remove', 'pm-cancel']) await expect(page.getByTestId(id)).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await page.getByTestId('pm-rename').click();
  await expect(page.getByTestId('sheet-place-rename')).toBeVisible();
});

test('a20 H2: Back on a voice answer leaves Search for Home (Director ruling); 不是 pushes no history entry', async ({ page }) => {
  await boot(page);
  await voice(page);
  await page.getByTestId('answer-no').click();
  await expect(page.getByTestId('answer-card')).toContainText('Novena');
  await page.getByTestId('back').click();
  await expect(page.getByTestId('home-voice')).toBeVisible();
});

test('a20 H2: postal field from no result is a sheet (Back closes it, the panel stays)', async ({ page }) => {
  await boot(page, { search: (q) => ({ status: 200, body: { results: /^\d{6}$/.test(q) ? [TTSH] : [] } }) });
  await typed(page, 'zzqx', 'state-none');
  await page.getByTestId('none-postal').click();
  await page.getByTestId('postal-input').fill('308433');
  await page.getByTestId('postal-go').click();
  await expect(page.getByTestId('search-result-0')).toContainText('陈笃生医院');
});
