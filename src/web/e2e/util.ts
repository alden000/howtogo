import type { Page } from '@playwright/test';

/** Skip the F1 first run: mark settings onboarded unless the test already stored settings. */
export async function onboarded(page: Page, extra: Record<string, unknown> = {}) {
  await page.addInitScript((x) => {
    try {
      // 2.0 (AC 64): an existing user who already saw What's new 2.0 (settings.whatsNewSeen); the What's new test forces it.
      const raw = localStorage.getItem('howtogo.settings');
      if (!raw) localStorage.setItem('howtogo.settings', JSON.stringify({ onboarded: true, whatsNewSeen: '2.0', ...x }));
      else {
        const s = JSON.parse(raw);
        if (s && typeof s === 'object' && !('whatsNewSeen' in s)) localStorage.setItem('howtogo.settings', JSON.stringify({ ...s, whatsNewSeen: '2.0' }));
      }
      localStorage.getItem('howtogo.whatsnew.v1') || localStorage.setItem('howtogo.whatsnew.v1', 'seen'); // the 1.x flag (a 1.3 build after rollback)
      // 1.2 QA-72: the one-time Home nudge (a Home without a postal code) has its own test (v12.spec); keep it off elsewhere.
      localStorage.getItem('howtogo.homeNudge.v1') || localStorage.setItem('howtogo.homeNudge.v1', '1');
      // QA-21: headless Chromium reports notifications as denied, which would put the "alerts need the app
      // open" note on every H5. Tests (like a real phone that allowed them) run with permission granted;
      // the prompt and the denied note have their own unit and QA tests.
      Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'granted' });
    } catch {
      /* ignore */
    }
  }, extra);
}

/** Lines from the app's change-only test log (window.__howtogoLog). */
export const logOf = (page: Page) => page.evaluate(() => [...(window.__howtogoLog ?? [])]);

/**
 * Tests stay hermetic: no third-party requests (fonts are self-hosted since QA-48; OneMap is stubbed).
 * QA-100: routes go on the browser context, not the page, so the service worker's own fetches (tiles) are stubbed too.
 */
export async function hermetic(page: Page) {
  await page.context().route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.context().route('https://www.onemap.gov.sg/**', (r) => r.fulfill({ status: 204 }));
}
