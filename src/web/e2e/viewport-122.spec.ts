/**
 * 2.0 integration: re-pointed at the 2.0 screens (H1 and H3 have no dock: their scroll and hero; H5 step card).
 * 1.2.2 (owner bug, S2): Home's "Take me home" dock was cropped below the screen on a Samsung phone (installed PWA,
 * large text) — 100dvh was taller than the area really visible. The stage now follows `--app-h`, measured from the
 * visual viewport. Here the visual viewport is emulated 48 px shorter than the layout viewport (a nav bar the
 * browser does not subtract from dvh) and, where Chromium supports it, a 34 px bottom safe-area inset is emulated
 * too. Every screen with a bottom dock / sheet keeps it — and its primary button — inside the visible height at
 * 100 % and 200 % text, and main.scroll still scrolls to its last child. Mock API (no network).
 */
import { expect, test, type Page } from '@playwright/test';
import { onboarded } from './util';

const W = 360;
const H = 740;
const NAV = 48; // the part of the layout viewport hidden under the system nav bar
const VISIBLE = H - NAV;
const INSET = 34;

test.use({ serviceWorkers: 'block', viewport: { width: W, height: H } });

async function boot(page: Page, textSize: 'standard' | 'xxlarge') {
  await page.addInitScript((nav) => {
    const fake = new EventTarget() as EventTarget & Record<string, number>;
    const props: Record<string, () => number> = {
      height: () => window.innerHeight - nav,
      width: () => window.innerWidth,
      scale: () => 1,
      offsetTop: () => 0,
      offsetLeft: () => 0,
      pageTop: () => 0,
      pageLeft: () => 0,
    };
    for (const [k, get] of Object.entries(props)) Object.defineProperty(fake, k, { get });
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => fake });
  }, NAV);
  await onboarded(page, { lang: 'en', textSize, motion: 'on' });
  // A bottom safe-area inset (env(safe-area-inset-bottom)), where this Chromium has the CDP override.
  let inset = 0;
  try {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride' as never, { insets: { top: 0, left: 0, right: 0, bottom: INSET } } as never);
    inset = INSET;
  } catch {
    /* older Chromium: the visual-viewport part still runs */
  }
  await page.goto('/?mock=1');
  return inset;
}

/** The element is fully inside the visible area (0…VISIBLE) and not clipped by any scrolling/hidden ancestor. */
async function fullyVisible(page: Page, sel: string) {
  const r = await page.locator(sel).first().evaluate((el, vis) => {
    const b = el.getBoundingClientRect();
    let clipped = false;
    for (let p = el.parentElement; p; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.overflowY === 'visible') continue;
      const pb = p.getBoundingClientRect();
      if (b.top < pb.top - 0.5 || b.bottom > pb.bottom + 0.5) clipped = true;
    }
    return { top: b.top, bottom: b.bottom, h: b.height, clipped, vis };
  }, VISIBLE);
  expect(r.h, `${sel} has height`).toBeGreaterThan(40);
  expect(r.top, `${sel} top`).toBeGreaterThanOrEqual(0);
  expect(r.bottom, `${sel} bottom ≤ visible height`).toBeLessThanOrEqual(VISIBLE + 0.5);
  expect(r.clipped, `${sel} not clipped by an ancestor`).toBe(false);
}

/**
 * QA-94: scroll the element into view and wait until its position is stable over two frames (late layout —
 * arrival chips, sign cards, fonts — or a smooth scroll can still move it). Readiness only: fullyVisible then
 * makes the same assertions as before.
 */
async function settleIntoView(page: Page, sel: string) {
  await page.locator(sel).first().evaluate(async (el) => {
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    let last = NaN;
    for (let i = 0; i < 40; i++) {
      el.scrollIntoView({ block: 'nearest', behavior: 'instant' as ScrollBehavior });
      await frame();
      const top = el.getBoundingClientRect().top;
      if (top === last) return;
      last = top;
    }
  });
}

/** main.scroll scrolls far enough to show its last child completely. */
async function scrollsToEnd(page: Page) {
  const r = await page.locator('main.scroll').last().evaluate((el) => {
    el.scrollTop = el.scrollHeight;
    const last = el.lastElementChild!.getBoundingClientRect();
    return { last: last.bottom, box: el.getBoundingClientRect().bottom };
  });
  expect(r.last, 'last child reachable').toBeLessThanOrEqual(r.box + 0.5);
  expect(r.box).toBeLessThanOrEqual(VISIBLE + 0.5);
}

for (const textSize of ['standard', 'xxlarge'] as const) {
  const pct = textSize === 'standard' ? 100 : 200;
  test.describe(`${pct} % text, visual viewport ${NAV} px short`, () => {
    test('the stage follows the visible height (--app-h)', async ({ page }) => {
      await boot(page, textSize);
      await expect(page.getByTestId('set-your-home')).toBeVisible();
      const m = await page.evaluate(() => ({ app: getComputedStyle(document.documentElement).getPropertyValue('--app-h').trim(), stage: document.querySelector('.stage')!.getBoundingClientRect().height }));
      expect(m.app).toBe(`${VISIBLE}px`);
      expect(m.stage).toBe(VISIBLE);
    });

    test('Home (no dock in 2.0): 回家 row reachable inside the visible area; Settings scroll', async ({ page }) => {
      await boot(page, textSize);
      await expect(page.getByTestId('set-your-home')).toBeVisible();
      // 2.0 Home has no dock: the voice hero is fully visible and the page scrolls to its last child.
      await fullyVisible(page, '[data-testid=home-voice]');
      await scrollsToEnd(page);
      await page.goto('/settings');
      await expect(page.locator('main.scroll').last()).toBeVisible();
      await scrollsToEnd(page);
    });

    test('H3 dock (就走这条) and H5 step card (再说一遍 / 下一步)', async ({ page }) => {
      await boot(page, textSize);
      await page.getByTestId('home-type').click();
      await page.getByTestId('search-input').fill('tan tock');
      await page.getByTestId('search-result-0').click();
      await expect(page.getByTestId('route-card')).toBeVisible();
      // H3 has no dock in 2.0: 就走这条 sits in the scroll; it scrolls fully into the visible area.
      await settleIntoView(page, '[data-testid=go-this-way]');
      await fullyVisible(page, '[data-testid=go-this-way]');
      await scrollsToEnd(page);
      await page.getByTestId('go-this-way').click();
      await expect(page).toHaveURL(/\/guide$/);
      const card = page.getByTestId('stepcard');
      await expect(card).toBeVisible();
      // The 2.0 card scrolls inside its own column (.b-gscroll): that column ends inside the visible height.
      const c = await page.locator('.b-gscroll').evaluate((el) => el.getBoundingClientRect().bottom);
      expect(c, 'step column bottom ≤ visible height').toBeLessThanOrEqual(VISIBLE + 0.5);
      for (const id of ['again', 'next']) {
        await settleIntoView(page, `[data-testid=${id}]`);
        await fullyVisible(page, `[data-testid=${id}]`);
      }
    });
  });
}

test('without an inset the stage is the full layout viewport (no change for normal browsers)', async ({ page }) => {
  await onboarded(page, { lang: 'en', motion: 'on' });
  await page.goto('/?mock=1');
  await expect(page.getByTestId('set-your-home')).toBeVisible();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--app-h').trim())).toBe(`${H}px`);
  expect(await page.evaluate(() => document.querySelector('.stage')!.getBoundingClientRect().height)).toBe(H);
});
