/**
 * 2.0.5 multilingual voice: the mic records a clip (MediaRecorder), /api/voice turns it into text (Whisper) and
 * place searches (Claude), and the first query is searched like typed text, with "你要找：…" shown small.
 *  - mic → 正在听… (live meter) → quiet stops it → 正在想… → the confirm card, 你要找：“Toa Payoh 巴刹” (the server's
 *    clean `heard`, 2.0.6; the raw transcript is never shown);
 *  - 2.0.6: a misheard transcript ("or else you don't borrow Market") never shows; "Found by …" is hidden when it
 *    only repeats the banner, and typed searches (after 改) still show their quiet line;
 *  - the server resting (429 voice_cap) → 请再说一次 with the browser's own recognizer (Web Speech) → results.
 * Hermetic: /api stubbed, microphone / MediaRecorder / AudioContext / SpeechRecognition faked, service worker blocked.
 */
import { expect, test, type Page, type Route } from '@playwright/test';
import { hermetic, onboarded } from './util';

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

interface Boot {
  voice: (r: Route) => Promise<void>;
  /** 2.0.6: the search's `guess` for a query (the "Found by …" / "Showing places for …" line). */
  guess?: (q: string) => string | undefined;
}

async function boot(page: Page, o: Boot, path = '/?voice=whisper') {
  await hermetic(page);
  await onboarded(page, { lang: 'zh', name: '林阿姨' });
  const searches: string[] = [];
  await page.route('**/api/**', async (r) => {
    const u = new URL(r.request().url());
    if (u.pathname === '/api/voice') return o.voice(r);
    if (u.pathname === '/api/search') {
      searches.push(u.search);
      const q = u.searchParams.get('q') ?? '';
      const guess = o.guess?.(q);
      return r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ results: [{ name: q.toUpperCase(), lat: 1.3343, lng: 103.8563, address: `74 LORONG 4 TOA PAYOH ${q.toUpperCase()} SINGAPORE 310074`, postal: '310074' }], ...(guess ? { guess } : {}) }),
      });
    }
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ results: [], lines: [], stations: [] }) });
  });
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__level = 0;
    w.__gum = 0;
    w.__srStarts = 0;
    const stream = { getTracks: () => [{ stop() {} }] };
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: () => {
          w.__gum = (w.__gum as number) + 1;
          w.__activeAtGum = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation?.isActive ?? null;
          return Promise.resolve(stream);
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
    // The Web Speech fallback: hears "Bishan" shortly after start().
    class FakeSR {
      lang = '';
      interimResults = false;
      maxAlternatives = 1;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        w.__srStarts = (w.__srStarts as number) + 1;
        setTimeout(() => {
          this.onresult?.({ results: [Object.assign([{ transcript: 'Bishan', confidence: 0.9 }], { isFinal: true })] });
          this.onend?.();
        }, 400);
      }
      stop() {
        this.onend?.();
      }
      abort() {
        this.onend?.();
      }
    }
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: FakeSR });
    Object.defineProperty(window, 'webkitSpeechRecognition', { configurable: true, value: FakeSR });
  });
  await page.goto(path);
  await expect(page.getByTestId('home-voice')).toBeVisible();
  return searches;
}

const setLevel = (page: Page, l: number) => page.evaluate((l) => ((window as unknown as Record<string, unknown>).__level = l), l);
const w = <T>(page: Page, k: string) => page.evaluate((k) => (window as unknown as Record<string, unknown>)[k], k) as Promise<T>;

test('mic → 正在听 (meter) → 正在想 → results, 你要找：… shown small', async ({ page }) => {
  let posted: { type: string | null; size: number } | null = null;
  const searches = await boot(page, {
    async voice(r) {
      posted = { type: r.request().headers()['content-type'] ?? null, size: r.request().postDataBuffer()?.length ?? 0 };
      await new Promise((res) => setTimeout(res, 700)); // Whisper + Claude take a moment: 正在想… stays up
      await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ said: '我要去 Toa Payoh 巴刹', heard: 'Toa Payoh 巴刹', lang: 'zh', queries: ['Toa Payoh market', 'Toa Payoh'] }) });
    },
  });
  await page.getByTestId('home-voice').click();
  // The microphone was asked inside the tap (Chrome's prompt needs it).
  expect(await w<number>(page, '__gum')).toBe(1);
  expect(await w<boolean | null>(page, '__activeAtGum')).not.toBe(false);
  await expect(page.getByTestId('voice-stage')).toHaveAttribute('data-stage', 'listen');
  await expect(page.getByTestId('voice-stage')).toHaveText('正在听…');
  await expect(page.getByTestId('voice-meter')).toBeVisible();
  await page.waitForTimeout(400);
  await setLevel(page, 0.15);
  await page.waitForTimeout(900);
  await setLevel(page, 0.001);
  await expect(page.getByTestId('voice-stage')).toHaveText('正在想…');
  await expect(page.getByTestId('voice-meter')).toHaveCount(0);
  await expect(page.getByTestId('confirm-title')).toBeVisible();
  await expect(page.getByTestId('search-heard')).toContainText('你要找：“Toa Payoh 巴刹”');
  await expect(page.getByTestId('search-change')).toHaveText('改');
  await expect(page.getByText('我要去')).toHaveCount(0);
  expect(posted).toEqual({ type: 'audio/webm;codecs=opus', size: 4000 });
  // The first query is searched like typed text, the other one rides along as an alternative.
  const first = new URLSearchParams(searches[0]!);
  expect(first.get('q')).toBe('Toa Payoh market');
  expect(first.getAll('alt')).toEqual(['Toa Payoh']);
});

test('2.0.6: a misheard transcript never shows; Found by hidden when it repeats the banner; typed after 改 keeps its line', async ({ page }) => {
  const searches = await boot(page, {
    async voice(r) {
      await r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ said: "or else you don't borrow Market", heard: 'Tiong Bahru Market', lang: 'en', queries: ['Tiong Bahru Market'] }),
      });
    },
    guess: (q) => (/tiong|bahru/i.test(q) ? 'Tiong Bahru Market' : undefined),
  });
  await page.getByTestId('home-voice').click();
  await expect(page.getByTestId('voice-meter')).toBeVisible();
  await page.waitForTimeout(400);
  await setLevel(page, 0.15);
  await page.waitForTimeout(900);
  await setLevel(page, 0.001);
  await expect(page.getByTestId('confirm-title')).toBeVisible();
  await expect(page.getByTestId('search-heard')).toContainText('你要找：“Tiong Bahru Market”');
  await expect(page.getByText("don't borrow")).toHaveCount(0);
  await expect(page.getByTestId('search-guess-line')).toHaveCount(0);
  expect(new URLSearchParams(searches[0]!).get('q')).toBe('Tiong Bahru Market');
  // 改 still opens typing with the query in the field; a typed search keeps its quiet line.
  await page.getByTestId('search-change').click();
  await expect(page.getByTestId('search-input')).toHaveValue('Tiong Bahru Market');
  await page.getByTestId('search-input').fill('tiong bahru mkt');
  await expect(page.getByTestId('search-guess-line')).toContainText('Tiong Bahru Market');
});

test('server resting (429 voice_cap) → 请再说一次 with the browser recognizer → results', async ({ page }) => {
  let calls = 0;
  const searches = await boot(page, {
    async voice(r) {
      calls++;
      await r.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ error: { code: 'voice_cap', message: 'resting' } }) });
    },
  });
  await page.getByTestId('home-voice').click();
  await expect(page.getByTestId('voice-meter')).toBeVisible();
  await page.waitForTimeout(400);
  await setLevel(page, 0.15);
  await page.waitForTimeout(900);
  await setLevel(page, 0.001);
  await expect(page.getByTestId('confirm-title')).toBeVisible();
  expect(calls).toBe(1);
  expect(await w<number>(page, '__srStarts')).toBe(1);
  expect(new URLSearchParams(searches[0]!).get('q')).toBe('Bishan');
  // Next time the mic goes straight to the browser recognizer (no recording, no upload).
  await page.goBack();
  await expect(page.getByTestId('home-voice')).toBeVisible();
  await page.getByTestId('home-voice').click();
  await expect(page.getByTestId('confirm-title')).toBeVisible();
  expect(await w<number>(page, '__gum')).toBe(1);
  expect(await w<number>(page, '__srStarts')).toBe(2);
  expect(calls).toBe(1);
});

test('2.0.5-rc.2 opt-in: no flag → Web Speech (nothing recorded); ?voice=whisper on, remembered; ?voice=web off again', async ({ page }) => {
  let calls = 0;
  const ok = async (r: Route) => {
    calls++;
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ said: 'Bishan MRT', heard: 'Bishan MRT', lang: 'en', queries: ['Bishan MRT'] }) });
  };
  await boot(page, { voice: ok }, '/');
  await page.getByTestId('home-voice').click();
  await expect(page.getByTestId('confirm-title')).toBeVisible();
  expect(await w<number>(page, '__gum')).toBe(0);
  expect(await w<number>(page, '__srStarts')).toBe(1);
  // On: the clip path, and it stays on after a plain reload.
  await page.goto('/?voice=whisper');
  await page.goto('/');
  await page.getByTestId('home-voice').click();
  await expect(page.getByTestId('voice-meter')).toBeVisible();
  expect(await w<number>(page, '__gum')).toBe(1);
  expect(await w<number>(page, '__srStarts')).toBe(0);
  // Off again.
  await page.goto('/?voice=web');
  await page.goto('/');
  await page.getByTestId('home-voice').click();
  await expect(page.getByTestId('confirm-title')).toBeVisible();
  expect(await w<number>(page, '__gum')).toBe(0);
  expect(await w<number>(page, '__srStarts')).toBe(1);
  expect(calls).toBe(0);
});
