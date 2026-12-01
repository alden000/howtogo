/**
 * Round B 2.0 screens (STYLE-GUIDE v2.0 H3, H3a, H5 step kinds, H6, H6b, H12, G1, G-all, M, end trip): v2 baselines
 * (`v2-{frame}-{state}-{theme}-{size}-{lang}.png`) and the 1.x fixes that must survive the rebuild:
 *  1.2.2 the guidance band + card + map row stay inside the visible viewport (--app-h);
 *  1.2.3 the last walk step draws a sign card, no stretched icon, no mid-word break;
 *  never invent: with no stop index (`?scn=stops:none`) the pole card shows only her bus, no "+N", no road.
 * Demo platform + mock API (no network). The plan is seeded (H3 is reached without Home, which round A rebuilds).
 */
import { expect, test, type Page } from '@playwright/test';
import { hermetic, onboarded } from './util';
import { stableGuidance } from './stable';

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });

type W = Window & { __howtogo: any; __howtogoLog: string[] };
const TTSH = { name: 'Tan Tock Seng Hospital', zh: '陈笃生医院', address: '11 Jalan Tan Tock Seng Singapore 308433', postal: '308433', lat: 1.32135, lng: 103.8465 };

type To = { name: string; zh?: string; address: string; postal: string; lat: number; lng: number };
const RAFFLES: To = { name: 'Raffles Place MRT Station (NS26)', zh: '莱佛士坊地铁站', address: '5 Raffles Place Singapore 048618', postal: '048618', lat: 1.28393, lng: 103.85144 };
const FAM = [{ name: '美玲', relation: 'daughter', phone: '+6591234567', lang: 'zh' }];

async function toRoutes(
  page: Page,
  o: { lang?: 'zh' | 'en'; size?: 100 | 200; theme?: 'light' | 'dark'; scn?: string; reduce?: boolean; voices?: 'none'; to?: To; family?: boolean } = {},
) {
  await hermetic(page);
  // QA-87 / review M-1: zh + en voices (no 1.5 s trip-note race; `voices: 'none'` = empty list, the note), clock pinned ("HH:MM 到")
  await stableGuidance(page, { voices: o.voices });
  if (o.family) await page.addInitScript((c) => localStorage.getItem('howtogo.family.v1') || localStorage.setItem('howtogo.family.v1', JSON.stringify(c)), FAM);
  if (o.theme) await page.emulateMedia({ colorScheme: o.theme, reducedMotion: o.reduce ? 'reduce' : 'no-preference' });
  await onboarded(page, { lang: o.lang ?? 'zh', textSize: o.size === 200 ? 'xxlarge' : 'standard', motion: 'off', theme: o.theme ?? 'light' });
  await page.addInitScript((to) => {
    if (!sessionStorage.getItem('howtogo.plan')) sessionStorage.setItem('howtogo.plan', JSON.stringify({ from: null, to, options: [], selected: 0 }));
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: () => Promise.resolve({ release: () => Promise.resolve(), addEventListener() {} }) } });
  }, o.to ?? TTSH);
  await page.goto(`/routes?demo=1&demoMs=100000${o.scn ? `&scn=${o.scn}` : ''}`);
  await page.waitForFunction(() => '__howtogo' in window);
  await expect(page.getByTestId('route-card')).toBeVisible({ timeout: 15_000 });
}

async function toGuide(page: Page, o: Parameters<typeof toRoutes>[1] = {}) {
  await toRoutes(page, o);
  await page.getByTestId('go-this-way').click();
  await expect(page.getByTestId('stepcard')).toBeVisible();
}

const kind = (page: Page) => page.getByTestId('stepcard').getAttribute('data-kind');
async function toKind(page: Page, k: string) {
  for (let i = 0; i < 8 && (await kind(page)) !== k; i++) await page.getByTestId('next').click();
  expect(await kind(page)).toBe(k);
}
const runUntil = (page: Page, line: string) =>
  page.evaluate(async (l) => {
    const w = window as unknown as W;
    for (let i = 0; i < 4000 && !w.__howtogoLog.includes(l); i++) {
      if (!w.__howtogo.platform.fake.step()) break;
      if (i % 4 === 3) await new Promise((r) => setTimeout(r, 0));
    }
    return w.__howtogoLog.includes(l);
  }, line);

const shot = (page: Page, name: string) => expect(page).toHaveScreenshot(`${name}.png`, { animations: 'disabled', mask: [page.locator('[data-testid=arrchip] .fresh')] });
/** F1 shots of a 100 % step card: the "· 23:59 到" clock is real time, so it is masked (QA-87). */
const shotT = (page: Page, name: string) => expect(page).toHaveScreenshot(`${name}.png`, { animations: 'disabled', mask: [page.locator('[data-testid=arrchip] .fresh'), page.locator('[data-testid=step-no] .x-big')] });

test.describe('baselines', () => {
  for (const theme of ['light', 'dark'] as const)
    for (const size of [100, 200] as const) {
      test(`H3 best + H3a + H5 kinds · ${theme} ${size}`, async ({ page }) => {
        await toRoutes(page, { theme, size });
        await shot(page, `v2-H3-best-${theme}-${size}-zh`);
        await page.getByTestId('routes-other').click();
        await expect(page.getByTestId('other-routes')).toBeVisible();
        await shot(page, `v2-H3a-alternatives-${theme}-${size}-zh`);
        await page.goBack();
        await page.getByTestId('go-this-way').click();
        await expect(page.getByTestId('stepcard')).toBeVisible();
        for (const k of ['walk', 'wait-bus', 'ride-bus', 'last-walk']) {
          await toKind(page, k);
          if (k === 'wait-bus') await expect(page.getByTestId('arrchip')).toBeVisible();
          await page.waitForTimeout(300);
          await shot(page, `v2-H5-${k.replace('-', '')}-${theme}-${size}-zh`);
        }
      });
    }

  test('H6, H6b, H12, G1, G-all, end trip · light 100', async ({ page }) => {
    await toGuide(page);
    // 2.0.6: 放口袋 sits below the mini map (a click scrolls the card); let the map's slot settle first so the
    // scroll, and the card behind the sheets below, is the same every run.
    await page.waitForFunction(() => (window as unknown as { __howtogoLog: string[] }).__howtogoLog.some((l) => l.startsWith('minimap:ready')), undefined, { timeout: 20_000 });
    await page.waitForTimeout(500);
    await page.getByTestId('pocket').click();
    await expect(page.getByTestId('pocket-view')).toBeVisible();
    await shot(page, 'v2-G1-walk-light-100-zh');
    await page.getByTestId('pocket-show').click();
    await page.getByTestId('step-no').click();
    await expect(page.getByTestId('sheet-allsteps')).toBeVisible();
    await shot(page, 'v2-G-all-light-100-zh');
    await page.goBack();
    await page.getByTestId('end').click();
    await expect(page.getByTestId('end-trip-no')).toBeVisible();
    await shot(page, 'v2-H5-endtrip-light-100-zh');
    await page.getByTestId('end-trip-no').click();
    expect(await runUntil(page, 'alert:next')).toBe(true);
    await expect(page.getByTestId('getoff-next')).toBeVisible();
    await shot(page, 'v2-H6-bus-light-100-zh');
    expect(await runUntil(page, 'alert:now')).toBe(true);
    await expect(page.getByTestId('getoff-now')).toBeVisible();
    await shot(page, 'v2-H6b-bus-light-100-zh');
    expect(await runUntil(page, 'trip:arrived')).toBe(true);
    await expect(page.getByTestId('arrived')).toBeVisible();
    await shot(page, 'v2-H12-notshared-light-100-zh');
  });
});

test('1.2.2: band, card and map row inside the visible viewport; Back → End sheet, Back again keeps the trip', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 700 });
  await toGuide(page, { size: 200 });
  const bottom = await page.evaluate(() => Math.max(...[...document.querySelectorAll('.b-guide, .b-gscroll, .b-band')].map((e) => e.getBoundingClientRect().bottom)));
  expect(bottom).toBeLessThanOrEqual(page.viewportSize()!.height + 1);
  await page.goBack();
  await expect(page.getByTestId('sheet-endtrip')).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId('sheet-endtrip')).toHaveCount(0);
  await expect(page.getByTestId('stepcard')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('howtogo.trip.v1'))).not.toBeNull();
});

for (const size of [100, 200] as const)
  test(`1.2.3: last walk step draws the destination card, no stretched icon, no mid-word break (${size} %)`, async ({ page }) => {
    await toGuide(page, { size });
    await toKind(page, 'last-walk');
    const card = page.getByTestId('stepcard');
    await expect(card.locator('[data-testid=signcard][data-kind=dest]')).toContainText('陈笃生医院');
    for (const r of await card.locator('svg').evaluateAll((s) => s.map((e) => e.getBoundingClientRect()).filter((b) => b.width && b.height).map((b) => b.width / b.height))) expect(r).toBeLessThan(1.6);
    const instr = await page.getByTestId('instr').evaluate((e) => ({ w: e.getBoundingClientRect().width, card: e.closest('section')!.getBoundingClientRect().width }));
    expect(instr.w / instr.card).toBeGreaterThan(0.55);
  });

test('never invent: no stop index → only her bus on the pole, no "+N", no road', async ({ page }) => {
  await toGuide(page, { scn: 'stops:none' });
  const pole = page.locator('[data-testid=signcard][data-kind=pole]');
  await expect(pole).toBeVisible();
  await expect(pole.getByTestId('sign-service')).toHaveCount(1);
  await expect(pole.getByTestId('sign-more')).toHaveCount(0);
  await expect(pole.getByTestId('sign-road')).toHaveCount(0);
});

test('map view is full screen on demand (never a strip); Back returns to the step card', async ({ page }) => {
  await toGuide(page);
  // 2.0.6: the walk step's mini map (.mm-canvas) is the only map in the card; the full map is on demand.
  const full = page.locator('.maplibregl-map:not(.mm-canvas)');
  await expect(full).toHaveCount(0);
  await page.getByTestId('show-map').click();
  await expect(page.getByTestId('map-view')).toBeVisible();
  await expect(page.getByTestId('map-credit').first()).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId('stepcard')).toBeVisible();
  await expect(full).toHaveCount(0);
});

// ------------------------------------------------------------------ F1 2.0 fixes (Creative review H-1…H-4, M-1, M-2, M-4, M-5)

/** The element is fully inside the viewport and its text does not overflow it. */
async function fits(page: Page, id: string) {
  const r = await page.getByTestId(id).evaluate((e) => {
    const b = e.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(e);
    const t = range.getBoundingClientRect();
    return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, tt: t.top, tb: t.bottom, tl: t.left, tr: t.right, sw: e.scrollWidth, cw: e.clientWidth, sh: e.scrollHeight, ch: e.clientHeight, vw: innerWidth, vh: innerHeight };
  });
  const msg = `${id} ${JSON.stringify(r)}`;
  expect(r.top, msg).toBeGreaterThanOrEqual(-0.5);
  expect(r.left, msg).toBeGreaterThanOrEqual(-0.5);
  expect(r.bottom, msg).toBeLessThanOrEqual(r.vh + 0.5);
  expect(r.right, msg).toBeLessThanOrEqual(r.vw + 0.5);
  expect(r.sw, msg).toBeLessThanOrEqual(r.cw + 1);
  expect(r.sh, msg).toBeLessThanOrEqual(r.ch + 1);
  expect(r.tt, msg).toBeGreaterThanOrEqual(r.top - 1);
  expect(r.tb, msg).toBeLessThanOrEqual(r.bottom + 1);
  expect(r.tl, msg).toBeGreaterThanOrEqual(r.left - 1);
  expect(r.tr, msg).toBeLessThanOrEqual(r.right + 1);
}
/** Rendered line count of a block. */
const lines = (page: Page, sel: string) => page.locator(sel).evaluate((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)));

const SIZES = [
  { w: 360, h: 740, tag: '-360' },
  { w: 390, h: 844, tag: '' },
] as const;

test.describe('F1: 200 % geometry (primary action in view, no button-text overflow)', () => {
  for (const vp of SIZES)
    for (const theme of ['light', 'dark'] as const) {
      test(`H5 wait-bus · ${vp.w}×${vp.h} ${theme} 200 %`, async ({ page }) => {
        await page.setViewportSize({ width: vp.w, height: vp.h });
        await toGuide(page, { theme, size: 200, family: true });
        await page.evaluate(() => document.fonts.ready);
        // H-4: 我上车了 and 再说一遍 above the fold on the wait step; no "上车前看清楚" line; no stop code at big text.
        await toKind(page, 'wait-bus');
        await expect(page.getByTestId('arrchip')).toBeVisible();
        await page.waitForTimeout(300);
        await fits(page, 'im-on');
        await fits(page, 'again');
        await expect(page.getByTestId('bus-check')).toHaveCount(0);
        await expect(page.locator('[data-testid=stepcard] [data-testid=sign-code]')).toBeHidden();
        // 390 × 844 @200 % wait-bus is the kinds test's `v2-H5-waitbus-light-200-zh` (one file, one writer: QA-86).
        if (theme === 'light' && vp.tag) await shot(page, `v2-H5-waitbus-light${vp.tag}-200-zh`);
      });
      test(`H6 · H6b · H12 · ${vp.w}×${vp.h} ${theme} 200 %`, async ({ page }) => {
        await page.setViewportSize({ width: vp.w, height: vp.h });
        await toGuide(page, { theme, size: 200, family: true });
        await page.evaluate(() => document.fonts.ready);
        // H-2: 知道了 in view (sticky), the alert on one line, the sign card = the stop name only.
        expect(await runUntil(page, 'alert:next')).toBe(true);
        await expect(page.getByTestId('getoff-next')).toBeVisible();
        await page.waitForTimeout(500);
        await fits(page, 'getoff-ack');
        expect(await lines(page, '#ga-t')).toBe(1);
        const sign = page.locator('[data-testid=getoff-sign] [data-testid=signcard]');
        await expect(sign.getByTestId('sign-name')).toBeVisible();
        await expect(sign.getByTestId('sign-code')).toBeHidden();
        await expect(page.locator('[data-testid=getoff-sign] .see')).toContainText('窗外会看到：');
        if (theme === 'light') await shot(page, `v2-H6-bus-light${vp.tag}-200-zh`);
        // H-3: 知道了 in view on the takeover; the sign plate is saffron, not ink on ink.
        expect(await runUntil(page, 'alert:now')).toBe(true);
        await expect(page.getByTestId('getoff-now')).toBeVisible();
        await page.waitForTimeout(600);
        await fits(page, 'getoff-now-ack');
        expect(await page.locator('[data-testid=getoff-sign] .plate').evaluate((e) => getComputedStyle(e).backgroundColor)).toBe('rgb(255, 210, 63)');
        if (theme === 'light') await shot(page, `v2-H6b-bus-light${vp.tag}-200-zh`);
        // H-1: 告诉美玲我到了 is a 2.0 .bt sec whose label stays inside it; 完成 in view.
        expect(await runUntil(page, 'trip:arrived')).toBe(true);
        await expect(page.getByTestId('arrived')).toBeVisible();
        await page.waitForTimeout(400);
        await expect(page.getByTestId('arrived-tell')).toHaveText('告诉美玲我到了');
        await expect(page.getByTestId('arrived-tell')).toHaveClass(/\bbt\b.*\bsec\b/);
        await page.getByTestId('arrived-tell').scrollIntoViewIfNeeded();
        await fits(page, 'arrived-tell');
        await fits(page, 'arrived-done');
        if (theme === 'light') await shot(page, `v2-H12-notshared-light${vp.tag}-200-zh`);
      });
    }
});

test('F1 H-3b: light 100 % H6b sign card is saffron on the ink takeover', async ({ page }) => {
  await toGuide(page);
  expect(await runUntil(page, 'alert:now')).toBe(true);
  await expect(page.getByTestId('getoff-now')).toBeVisible();
  expect(await page.locator('[data-testid=getoff-sign] .plate').evaluate((e) => getComputedStyle(e).backgroundColor)).toBe('rgb(255, 210, 63)');
});

test('F1 M-1: with no zh voice the note is in the first paint of H5 and the card never moves', async ({ page }) => {
  await toRoutes(page, { voices: 'none' });
  await page.waitForTimeout(1700); // the app-start voice check has settled (1.5 s timeout)
  await page.getByTestId('go-this-way').click();
  await expect(page.locator('[data-testid=trip-note][data-note=novoice]')).toBeVisible();
  const y0 = await page.getByTestId('instr').evaluate((e) => e.getBoundingClientRect().top);
  await page.waitForTimeout(1800);
  // The note used to arrive up to 1.5 s late and push the card down ~130 px; sub-pixel settling is fine.
  expect(Math.abs((await page.getByTestId('instr').evaluate((e) => e.getBoundingClientRect().top)) - y0)).toBeLessThan(2);
  expect(await page.getByTestId('no-voice').evaluate((e) => getComputedStyle(e).textDecorationLine)).toContain('underline');
  // The title keeps 中文语音 whole (no break inside the word); the link is ink, not primary.
  await expect(page.locator('[data-testid=trip-note] b .nb')).toHaveText('中文语音');
  expect(await page.locator('[data-testid=trip-note] b .nb').evaluate((e) => getComputedStyle(e).whiteSpace)).toBe('nowrap');
  await shotT(page, 'v2-H5-note-novoice-light-100-zh');
});

test('F1 M-4: the ride step shows the stop list (max 5 rows, her stop marked)', async ({ page }) => {
  await toGuide(page);
  await toKind(page, 'ride-bus');
  const list = page.getByTestId('ride-stops');
  await expect(list).toBeVisible();
  expect(await list.locator('li').count()).toBeLessThanOrEqual(5);
  await expect(list.locator('li.dest')).toHaveCount(1);
});

test('F1 M-5: the train next stop is "name · zh code" from the station table, never upper case', async ({ page }) => {
  await toGuide(page, { to: RAFFLES });
  await toKind(page, 'ride-train');
  await expect(page.getByTestId('next-stop')).toHaveText(/^下一站：[A-Z][a-z]+.* · \S+ NS\d+$/);
  await expect(page.getByTestId('ride-stops')).toBeVisible();
});

async function toTransfer(page: Page, o: Parameters<typeof toRoutes>[1] = {}) {
  await toRoutes(page, { ...o, to: RAFFLES });
  await page.getByTestId('routes-other').click();
  await expect(page.getByTestId('other-routes')).toBeVisible();
  const cards = page.locator('[data-testid^=other-route-]');
  const n = await cards.count();
  let picked = -1;
  for (let i = 0; i < n && picked < 0; i++) if ((await cards.nth(i).locator('li[data-kind=change]').count()) > 0) picked = i;
  expect(picked, 'an alternative with a change row (M-2 timeline)').toBeGreaterThanOrEqual(0);
  await page.getByTestId(`other-go-${picked}`).click();
  if (await page.getByTestId('go-this-way').isVisible().catch(() => false)) await page.getByTestId('go-this-way').click();
  await expect(page.getByTestId('stepcard')).toBeVisible();
  await toKind(page, 'transfer');
}

for (const v of [
  { size: 100 as const, w: 390, h: 844, tag: '-100' },
  { size: 200 as const, w: 390, h: 844, tag: '-200' },
  { size: 200 as const, w: 360, h: 740, tag: '-360-200' },
])
  test(`F1 M-2: MRT→MRT change shows the change card (${v.w} ${v.size} %)`, async ({ page }) => {
    await page.setViewportSize({ width: v.w, height: v.h });
    await toTransfer(page, { size: v.size });
    const card = page.locator('[data-testid=stepcard] [data-testid=signcard][data-kind=change]');
    await expect(card).toBeVisible();
    await expect(card.getByTestId('sign-line')).toHaveCount(2);
    await expect(page.getByTestId('instr')).toContainText('换车');
    await expect(page.getByTestId('im-on')).toBeVisible();
    await page.waitForTimeout(300);
    await shotT(page, `v2-H5-transfer-light${v.tag}-zh`);
  });
