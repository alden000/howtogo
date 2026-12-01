/**
 * QA 2.0.5 (multilingual voice, opt-in): the gaps the Developer's e2e/voice-205.spec.ts leaves.
 *  - Default path (no flag) WITH MediaRecorder present (h20 hides it): Web Speech exactly as in 2.0.4, no getUserMedia,
 *    no /api/voice; the denied-mic help sheet still comes up.
 *  - ?voice=whisper: 5xx and network failure → 请再说一次 + Web Speech → results; offline → Web Speech, no upload;
 *    getUserMedia refused → the same how-to-allow sheet; ?voice=web → off.
 * /api stubbed (h20 api20; /api/voice per test). Microphone / MediaRecorder / AudioContext faked.
 */
import { expect, test, type Page, type Route } from '@playwright/test';
import { boot20, need, say, tid, TTSH, type Api20 } from './h20';

type VoiceStub = (r: Route) => Promise<void>;

/** Fake mic + recorder (added after boot20's stt(), so MediaRecorder exists again). */
async function fakeMic(page: Page, gum: 'ok' | 'denied' = 'ok') {
  await page.addInitScript((mode) => {
    const w = window as unknown as Record<string, unknown>;
    w.__gum = 0;
    w.__level = 0;
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: () => {
          w.__gum = (w.__gum as number) + 1;
          if (mode === 'denied') return Promise.reject(Object.assign(new Error('denied'), { name: 'NotAllowedError' }));
          return Promise.resolve({ getTracks: () => [{ stop() {} }] });
        },
      },
    });
    class FakeMR {
      static isTypeSupported = (m: string) => m === 'audio/webm;codecs=opus';
      state = 'inactive';
      mimeType: string;
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      constructor(_s: unknown, o: { mimeType?: string }) {
        this.mimeType = o.mimeType ?? '';
      }
      start() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        this.ondataavailable?.({ data: new Blob([new Uint8Array(4000)], { type: this.mimeType }) });
        setTimeout(() => this.onstop?.(), 0);
      }
    }
    class FakeAC {
      createAnalyser() {
        return { fftSize: 1024, getFloatTimeDomainData: (b: Float32Array) => b.fill(w.__level as number) };
      }
      createMediaStreamSource() {
        return { connect() {} };
      }
      close() {
        return Promise.resolve();
      }
    }
    Object.defineProperty(window, 'MediaRecorder', { configurable: true, value: FakeMR });
    Object.defineProperty(window, 'AudioContext', { configurable: true, value: FakeAC });
  }, gum);
}

async function boot(page: Page, o: { path: string; voice?: VoiceStub; stt?: 'ok' | 'denied'; gum?: 'ok' | 'denied'; lang?: 'zh' | 'en'; api?: Api20 }) {
  const voiceCalls: string[] = [];
  await boot20(page, { path: '/', stt: o.stt ?? 'ok', clock: false, ...(o.lang ? { lang: o.lang } : {}), ...(o.api ? { api: o.api } : {}) }); // VAD needs a running Date.now
  await page.route('**/api/voice', async (r) => {
    voiceCalls.push(r.request().method());
    if (o.voice) return o.voice(r);
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ said: '我要去 Toa Payoh 巴刹', lang: 'zh', queries: ['Toa Payoh'] }) });
  });
  await fakeMic(page, o.gum);
  await page.goto(o.path);
  await need(page, 'home-voice');
  return voiceCalls;
}

const win = <T>(page: Page, k: string) => page.evaluate((k) => (window as unknown as Record<string, unknown>)[k], k) as Promise<T>;
const level = (page: Page, l: number) => page.evaluate((l) => ((window as unknown as Record<string, unknown>).__level = l), l);

/** Speak into the faked recorder: loud ~0.9 s, then quiet → VAD stops → upload. */
async function speak(page: Page) {
  await need(page, 'voice-meter');
  await page.waitForTimeout(400);
  await level(page, 0.15);
  await page.waitForTimeout(900);
  await level(page, 0.001);
}

test.describe('2.0.5 voice: default path untouched', () => {
  test('no flag, MediaRecorder present → Web Speech (no getUserMedia, no /api/voice) → results', async ({ page }) => {
    const calls = await boot(page, { path: '/' });
    await tid(page, 'home-voice').click();
    await need(page, 'search-listening');
    await page.waitForFunction(() => !!(window as unknown as { __sr?: unknown }).__sr);
    await expect(tid(page, 'voice-meter')).toHaveCount(0);
    await say(page, '陈笃生');
    await need(page, 'confirm-title');
    expect(await win<number>(page, '__gum')).toBe(0);
    expect(await win<number>(page, '__srStarts')).toBe(1);
    expect(calls).toEqual([]);
  });

  test('no flag, mic denied → the how-to-allow sheet (打字找地方 works), nothing recorded', async ({ page }) => {
    const calls = await boot(page, { path: '/', stt: 'denied' });
    await tid(page, 'home-voice').click();
    await need(page, 'sheet-mic-how');
    await tid(page, 'mic-how-type').click();
    await need(page, 'search-input');
    expect(await win<number>(page, '__gum')).toBe(0);
    expect(calls).toEqual([]);
  });
});

test.describe('2.0.5 voice: ?voice=whisper', () => {
  test('正在听 → 正在想 → results; 你说 shown; query searched', async ({ page }) => {
    const calls = await boot(page, {
      path: '/?voice=whisper',
      voice: async (r) => {
        await new Promise((res) => setTimeout(res, 700));
        await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ said: 'I want to go 陈笃生', lang: 'en', queries: ['Tan Tock Seng Hospital'] }) });
      },
    });
    const searches: string[] = [];
    page.on('request', (rq) => rq.url().includes('/api/search') && searches.push(new URL(rq.url()).searchParams.get('q') ?? ''));
    await tid(page, 'home-voice').click();
    await expect(tid(page, 'voice-stage')).toHaveText('正在听…');
    await speak(page);
    await expect(tid(page, 'voice-stage')).toHaveText('正在想…');
    await need(page, 'confirm-title');
    await expect(tid(page, 'search-heard')).toContainText('你要找：“I want to go 陈笃生”');
    expect(calls).toEqual(['POST']);
    expect(searches).toContain('Tan Tock Seng Hospital');
  });

  for (const [name, voice] of [
    ['503', (r: Route) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'upstream_error' } }) })],
    ['502 voice_failed', (r: Route) => r.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: { code: 'voice_failed' } }) })],
    ['429 rate_limited', (r: Route) => r.fulfill({ status: 429, headers: { 'Retry-After': '30' }, contentType: 'application/json', body: JSON.stringify({ error: { code: 'rate_limited' } }) })],
    ['network failure', (r: Route) => r.abort('failed')],
  ] as const) {
    test(`upload ${name} → 请再说一次 + Web Speech → results; next tap stays on Web Speech`, async ({ page }) => {
      const calls = await boot(page, { path: '/?voice=whisper', voice: voice as VoiceStub });
      await tid(page, 'home-voice').click();
      await speak(page);
      await page.waitForFunction(() => ((window as unknown as { __srStarts?: number }).__srStarts ?? 0) >= 1, null, { timeout: 8000 });
      await expect(tid(page, 'voice-stage')).toHaveText('请再说一次');
      await say(page, '陈笃生');
      await need(page, 'confirm-title');
      expect(calls).toEqual(['POST']);
      await page.goBack();
      await need(page, 'home-voice');
      await tid(page, 'home-voice').click();
      await page.waitForFunction(() => ((window as unknown as { __srStarts?: number }).__srStarts ?? 0) >= 2);
      expect(await win<number>(page, '__gum')).toBe(1);
      expect(calls).toEqual(['POST']);
    });
  }

  // Offline: Home's mic says 需要网络 (as in 2.0.4), and going offline while recording gives Search's 2.0.4 offline
  // state (说话找地方需要网络 / 打字找). Web Speech itself needs the network in Chrome, so this is the offline "fallback".
  test('offline while recording → no upload, the 2.0.4 offline state (打字找)', async ({ page, context }) => {
    const calls = await boot(page, { path: '/?voice=whisper' });
    await tid(page, 'home-voice').click();
    await need(page, 'voice-meter');
    await context.setOffline(true);
    await level(page, 0.15);
    await page.waitForTimeout(900);
    await level(page, 0.001);
    await expect(page.getByText('说话找地方需要网络')).toBeVisible();
    await expect(page.getByRole('button', { name: '打字找' })).toBeVisible();
    await page.waitForTimeout(1500);
    expect(calls).toEqual([]);
    await context.setOffline(false);
  });

  test('getUserMedia refused → the same how-to-allow sheet, no upload', async ({ page }) => {
    const calls = await boot(page, { path: '/?voice=whisper', gum: 'denied' });
    await tid(page, 'home-voice').click();
    await need(page, 'sheet-mic-how');
    expect(await win<number>(page, '__gum')).toBe(1);
    expect(calls).toEqual([]);
  });

  test('?voice=web turns it off (stored flag removed)', async ({ page }) => {
    const calls = await boot(page, { path: '/?voice=whisper' });
    expect(await page.evaluate(() => localStorage.getItem('howtogo.voice.whisper'))).toBe('1');
    await page.goto('/?voice=web');
    await need(page, 'home-voice');
    expect(await page.evaluate(() => localStorage.getItem('howtogo.voice.whisper'))).toBeNull();
    await page.goto('/');
    await tid(page, 'home-voice').click();
    await page.waitForFunction(() => !!(window as unknown as { __sr?: unknown }).__sr);
    await say(page, '陈笃生');
    await need(page, 'confirm-title');
    expect(await win<number>(page, '__gum')).toBe(0);
    expect(calls).toEqual([]);
  });
});

test.describe('2.0.5 privacy page', () => {
  test('the new voice line in zh and en', async ({ page }) => {
    await boot20(page, { path: '/privacy' });
    await expect(page.getByText('声音在我们的服务器上变成文字，不保存。')).toBeVisible();
    await boot20(page, { path: '/privacy', lang: 'en' });
    await expect(page.getByText('your clip becomes text on our server, never kept.')).toBeVisible();
  });
});

/**
 * QA 2.0.6 (dev-log 2.0.6-voice.1): the banner shows what they asked for (the Worker's clean `heard`), never Whisper's
 * raw words; without `heard` (Claude skipped → the Worker sends heard = said; an older answer has none) it shows `said`.
 * The "Found by …" quiet line is hidden when it only repeats the place, kept when it adds something and for typed searches.
 */
test.describe('2.0.6 voice banner: 你要找 / You asked for', () => {
  const MKT = { name: 'Tiong Bahru Market', address: '30 Seng Poh Road Singapore 168898', postal: '168898', lat: 1.2852, lng: 103.8325 };
  const api = (guess: string | undefined): Api20 => ({
    search: (q) => ({ status: 200, body: { results: [/tiong|bahru/i.test(q) ? MKT : TTSH], ...(guess && /tiong|bahru/i.test(q) ? { guess } : {}) } }),
  });
  const RAW = "or else you don't borrow Market";
  const answer = (b: Record<string, unknown>): VoiceStub => (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });

  for (const lang of ['zh', 'en'] as const) {
    test(`${lang}: heard shown, raw transcript never; "Found by" hidden when it repeats the place`, async ({ page }) => {
      await boot(page, { path: '/?voice=whisper', lang, api: api('Tiong Bahru Market'), voice: answer({ said: RAW, heard: 'Tiong Bahru Market', lang: 'en', queries: ['Tiong Bahru Market'] }) });
      await tid(page, 'home-voice').click();
      await speak(page);
      await need(page, 'confirm-title', 10_000);
      await expect(tid(page, 'search-heard')).toContainText(lang === 'zh' ? '你要找：“Tiong Bahru Market”' : 'You asked for: “Tiong Bahru Market”');
      await expect(tid(page, 'search-heard')).not.toContainText(/你说|You said/);
      expect(await page.locator('body').innerText()).not.toContain("don't borrow");
      expect(await page.locator('body').innerText()).not.toMatch(/你说|You said/);
      await expect(tid(page, 'search-guess-line')).toHaveCount(0);
      // screen readers get the same words
      const sr = await page.evaluate(() => [...document.querySelectorAll('[data-testid=search-heard] *, [data-testid=search-heard]')].map((e) => e.getAttribute('aria-label') ?? '').join(' '));
      expect(sr).not.toContain("don't borrow");
    });
  }

  test('Claude skipped (heard = said) and an answer without heard both show said', async ({ page }) => {
    await boot(page, { path: '/?voice=whisper', voice: answer({ said: '我要去 Toa Payoh 巴刹', heard: '我要去 Toa Payoh 巴刹', lang: 'zh', queries: ['我要去 Toa Payoh 巴刹'] }) });
    await tid(page, 'home-voice').click();
    await speak(page);
    await need(page, 'confirm-title', 10_000);
    await expect(tid(page, 'search-heard')).toContainText('你要找：“我要去 Toa Payoh 巴刹”');
    // no heard at all (a 2.0.5-shaped answer): falls back to said
    await boot(page, { path: '/?voice=whisper', voice: answer({ said: 'Toa Payoh 巴刹', lang: 'zh', queries: ['Toa Payoh'] }) });
    await tid(page, 'home-voice').click();
    await speak(page);
    await need(page, 'confirm-title', 10_000);
    await expect(tid(page, 'search-heard')).toContainText('你要找：“Toa Payoh 巴刹”');
  });

  test('"Found by" kept when the guess adds something the banner does not say', async ({ page }) => {
    await boot(page, { path: '/?voice=whisper', api: api('Tiong Bahru Market Food Centre'), voice: answer({ said: RAW, heard: 'Tiong Bahru', lang: 'en', queries: ['Tiong Bahru'] }) });
    await tid(page, 'home-voice').click();
    await speak(page);
    await need(page, 'confirm-title', 10_000);
    await expect(tid(page, 'search-heard')).toContainText('你要找：“Tiong Bahru”');
    await expect(tid(page, 'search-guess-line')).toContainText('Tiong Bahru Market Food Centre');
  });

  test('typed search keeps its "Showing places for" line', async ({ page }) => {
    await boot20(page, { path: '/', api: api('Tiong Bahru Market') });
    await tid(page, 'home-type').click();
    await (await need(page, 'search-input')).fill('tiong bahru');
    await need(page, 'search-result-0');
    await expect(tid(page, 'search-guess-line')).toContainText('Tiong Bahru Market');
    await expect(tid(page, 'search-heard')).toHaveCount(0);
  });
});
