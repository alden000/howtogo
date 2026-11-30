/**
 * 2.0.2 microphone permission (owner, Samsung Chrome / installed PWA: "the microphone permission option was never
 * shown"). Chrome only shows its mic prompt when SpeechRecognition.start() runs inside the user's tap.
 *  - the Home voice hero starts recognition during the click (navigator.userActivation is active at start());
 *  - the engine refusing the mic (not-allowed) → the calm "how to allow" sheet with 打字找地方;
 *  - the browser already says denied (Permissions API) → that sheet straight away, start() is never called.
 * Hermetic: /api stubbed, speech recognition scripted, service worker blocked.
 */
import { expect, test, type Page } from '@playwright/test';
import { hermetic, onboarded } from './util';

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

async function boot(page: Page, o: { refuse?: boolean; permission?: 'denied' | 'prompt' } = {}) {
  await hermetic(page);
  await onboarded(page, { lang: 'zh', name: '林阿姨' });
  await page.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ results: [], lines: [], stations: [] }) }));
  await page.addInitScript((o) => {
    const w = window as unknown as Record<string, unknown>;
    // 2.0.5: no MediaRecorder → the Web Speech path these tests script (the recorded-clip path: e2e/voice-205.spec.ts).
    Object.defineProperty(window, 'MediaRecorder', { configurable: true, value: undefined });
    w.__starts = 0;
    class FakeSR {
      lang = '';
      interimResults = false;
      maxAlternatives = 1;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        w.__starts = (w.__starts as number) + 1;
        w.__activeAtStart = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation?.isActive ?? null;
        w.__sr = this;
        if (o.refuse)
          setTimeout(() => {
            this.onerror?.({ error: 'not-allowed' });
            this.onend?.();
          }, 30);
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
    if (o.permission) {
      const st = { state: o.permission, addEventListener() {}, removeEventListener() {} };
      const q = navigator.permissions.query.bind(navigator.permissions);
      navigator.permissions.query = ((d: PermissionDescriptor) => (d.name === ('microphone' as PermissionName) ? Promise.resolve(st as unknown as PermissionStatus) : q(d))) as typeof navigator.permissions.query;
    }
  }, o);
  await page.goto('/');
  await expect(page.getByTestId('home-voice')).toBeVisible();
}

const w = <T>(page: Page, k: string) => page.evaluate((k) => (window as unknown as Record<string, unknown>)[k], k) as Promise<T>;

test('voice hero starts recognition inside the tap (user activation active at start())', async ({ page }) => {
  await boot(page, { permission: 'prompt' });
  await page.getByTestId('home-voice').click();
  await expect(page.getByTestId('search-listening')).toBeVisible();
  expect(await w<number>(page, '__starts')).toBe(1);
  expect(await w<boolean | null>(page, '__activeAtStart')).not.toBe(false);
  // Search adopted the running session: still one start().
  await page.waitForTimeout(300);
  expect(await w<number>(page, '__starts')).toBe(1);
});

test('mic refused (not-allowed) → the how-to-allow sheet with 打字找地方, no second request', async ({ page }) => {
  await boot(page, { refuse: true });
  await page.getByTestId('home-voice').click();
  await expect(page.getByTestId('sheet-mic-how')).toBeVisible();
  await expect(page.getByTestId('mic-how-type')).toBeVisible();
  await page.waitForTimeout(300);
  expect(await w<number>(page, '__starts')).toBe(1);
  await page.getByTestId('mic-how-type').click();
  await expect(page.getByTestId('search-input')).toBeVisible();
  await expect(page.getByTestId('search-mic')).toHaveCount(0);
});

test('browser already denied the mic → the sheet at once, start() never called', async ({ page }) => {
  await boot(page, { permission: 'denied' });
  await page.getByTestId('home-voice').click();
  await expect(page.getByTestId('sheet-mic-how')).toBeVisible();
  expect(await w<number>(page, '__starts')).toBe(0);
  await page.getByTestId('mic-how-type').click();
  await expect(page.getByTestId('search-input')).toBeVisible();
});
