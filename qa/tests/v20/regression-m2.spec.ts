/**
 * QA-88 regression, ported from the retired 1.x qa/tests/m2.spec.ts: the guided-trip runtime timing rules.
 * Same hooks and stubs as 1.x; 2.0 selectors (SELECTORS.md). Time rules use the Playwright clock.
 */
import { expect, test } from '@playwright/test';
import { count, cues, emitRel, logOf, runUntil, spoken, vib, type W } from '../m2helpers';
import { demo, start, stepNo, tid } from './reg';

test.use({ serviceWorkers: 'block' });
const GETOFF = [300, 150, 300, 150, 600];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

test('reg M2 AC 27/28/29: H6 → H6b ordering; second line at 2.2 s; one escalation after 20 s; none after the ride ends', async ({ page }) => {
  test.setTimeout(60_000);
  await page.clock.install();
  await demo(page);
  await start(page);
  await runUntil(page, 'alert:next');
  const sheet = tid(page, 'getoff-next');
  await expect(sheet).toContainText('下一站下车');
  await expect(sheet).toContainText('请现在按铃');
  expect((await vib(page)).some((p) => same(p, GETOFF)), 'get-off haptic').toBe(true);
  const s1 = (await spoken(page)).length;
  await page.clock.fastForward(2300);
  await expect.poll(async () => (await spoken(page)).length).toBeGreaterThan(s1);
  expect(await count(page, 'alert:escalate')).toBe(0);
  await page.clock.fastForward(15_000); // ≈ 17.3 s after show (the exact 20 s edge is a unit test)
  expect(await count(page, 'alert:escalate')).toBe(0);
  await page.clock.fastForward(3500);
  await expect.poll(() => count(page, 'alert:escalate')).toBe(1);
  await page.clock.fastForward(45_000);
  expect(await count(page, 'alert:escalate'), 'once only').toBe(1);
  const cancel0 = await page.evaluate(() => (window as unknown as W).__cancel);
  await runUntil(page, 'alert:now');
  expect(await page.evaluate(() => (window as unknown as W).__cancel), 'H6b interrupts speech').toBeGreaterThan(cancel0);
  await expect(tid(page, 'getoff-now')).toContainText('到站了，请下车');
  const c = await cues(page);
  expect(c.indexOf('get_off_next_stop')).toBeLessThan(c.indexOf('get_off_now'));
  await runUntil(page, 'alert:clear');
  const e0 = await count(page, 'alert:escalate');
  await page.clock.fastForward(25_000);
  expect(await count(page, 'alert:escalate')).toBe(e0);
  await expect(tid(page, 'getoff-now')).toHaveCount(0);
});

test('reg M2 AC 29: Back over an alert opens End trip; Back again returns to the alert (D8)', async ({ page }) => {
  await demo(page);
  await start(page);
  await runUntil(page, 'alert:next');
  await page.goBack();
  await expect(tid(page, 'sheet-endtrip')).toBeVisible();
  await page.goBack();
  await expect(tid(page, 'getoff-next')).toBeVisible();
});

test('reg M2 AC 7: stops left never counts up and reaches the alert', async ({ page }) => {
  await demo(page);
  await start(page);
  await runUntil(page, 'cue:boarded');
  const seen: number[] = await page.evaluate(async () => {
    const w = window as unknown as W;
    const out: number[] = [];
    for (let i = 0; i < 3000; i++) {
      const m = document.querySelector('[data-testid=stops-left]')?.textContent?.match(/-?\d+/);
      if (m) out.push(Number(m[0]));
      if (w.__howtogoLog.includes('alert:now') || !w.__howtogo.platform.fake.step()) break;
      await new Promise((r) => setTimeout(r, 0));
    }
    return out;
  });
  expect(seen.length).toBeGreaterThan(3);
  for (let i = 1; i < seen.length; i++) expect(seen[i], seen.join(',')).toBeLessThanOrEqual(seen[i - 1]!);
  expect(Math.min(...seen)).toBeGreaterThanOrEqual(0);
  expect(new Set(seen).size, seen.join(',')).toBeGreaterThan(1);
});

test('reg M2 AC 21: fixes with accuracy > 100 m and out-of-order fixes cause neither advance nor off route', async ({ page }) => {
  await demo(page);
  await start(page);
  await runUntil(page, 'loc:profile 2000');
  const s0 = await stepNo(page);
  for (let i = 1; i <= 5; i++) await emitRel(page, 0.004, 0.004 + i * 1e-5, 150, i * 1000);
  for (let i = 1; i <= 5; i++) await emitRel(page, 0.004, 0.004 + i * 1e-5, 8, -60_000 - i * 1000);
  await page.waitForTimeout(300);
  expect(await cues(page)).not.toContain('off_route');
  expect(await stepNo(page)).toBe(s0);
});

test('reg M2 AC 24/25: mute stops speech at once and persists; haptics continue; 再说一遍 speaks while muted', async ({ page }) => {
  await demo(page);
  await start(page);
  const mute = tid(page, 'guide-mute');
  const label0 = await mute.getAttribute('aria-label');
  const c0 = await page.evaluate(() => (window as unknown as W).__cancel);
  await mute.click();
  await expect(mute).not.toHaveAttribute('aria-label', label0!);
  expect(await page.evaluate(() => (window as unknown as W).__cancel)).toBeGreaterThan(c0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('howtogo.settings')!).muted)).toBe(true);
  const n0 = (await spoken(page)).length;
  const v0 = (await vib(page)).length;
  await tid(page, 'next').click();
  await page.waitForTimeout(300);
  expect((await spoken(page)).length, 'muted: nothing spoken on a step change').toBe(n0);
  expect((await vib(page)).length, 'haptics continue').toBeGreaterThan(v0);
  await tid(page, 'again').click();
  await expect.poll(async () => (await spoken(page)).length).toBe(n0 + 1);
  const mutedLabel = (await mute.getAttribute('aria-label'))!;
  await page.reload();
  await expect(tid(page, 'guide-mute')).toHaveAttribute('aria-label', mutedLabel);
});

test('reg M2 AC 39: wake lock held at start, released on End', async ({ page }) => {
  await demo(page);
  await start(page);
  await expect.poll(() => page.evaluate(() => (window as unknown as W).__wl.req)).toBe(1);
  await page.evaluate(() => {
    const w = window as unknown as W;
    w.__setVis('hidden');
    w.__setVis('visible');
  });
  await page.waitForTimeout(200);
  await tid(page, 'end').click();
  await tid(page, 'end-trip-yes').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as W).__wl.rel)).toBeGreaterThanOrEqual(1);
});

// ---------------------------------------------------------------- resume rules (AC 46)
const ageTrip = (page: import('@playwright/test').Page, ms: number) =>
  page.evaluate((d) => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (k === 'howtogo.trip.v1' && (window as unknown as { __aged?: boolean }).__aged) return;
      return set.call(this, k, v);
    };
    const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
    const aged = JSON.parse(localStorage.getItem('howtogo.trip.v1')!, (_k, v) =>
      typeof v === 'number' && v > 1e12 && v < 1e13 ? v - d : typeof v === 'string' && iso.test(v) && !Number.isNaN(Date.parse(v)) ? new Date(Date.parse(v) - d).toISOString() : v,
    );
    localStorage.setItem('howtogo.trip.v1', JSON.stringify(aged));
    (window as unknown as { __aged?: boolean }).__aged = true;
  }, ms);
async function startedRide(page: import('@playwright/test').Page) {
  await start(page);
  await runUntil(page, 'cue:boarded');
  await page.evaluate(() => (window as unknown as W).__howtogo.store.flushTrip());
}

test('reg M2 AC 46: stale trip (older than ETA + 2 h) asks Continue / End on Home; Continue resumes', async ({ page }) => {
  await demo(page);
  await startedRide(page);
  await ageTrip(page, 3 * 3600_000);
  await page.reload();
  await expect(tid(page, 'stale-trip')).toBeVisible();
  await expect(tid(page, 'stepcard')).toHaveCount(0);
  expect(await logOf(page)).toContain('state:resume-ask');
  await tid(page, 'stale-continue').click();
  await expect(tid(page, 'stepcard')).toBeVisible();
});

test('reg M2 AC 46: stale → End clears the trip; older than 24 h is dropped silently', async ({ page }) => {
  await demo(page);
  await startedRide(page);
  await ageTrip(page, 3 * 3600_000);
  await page.reload();
  await tid(page, 'stale-end').click();
  await expect(tid(page, 'home-voice')).toBeVisible();
  expect([null, 'null']).toContain(await page.evaluate(() => localStorage.getItem('howtogo.trip.v1')));
  const p2 = await page.context().newPage();
  await demo(p2);
  await startedRide(p2);
  await ageTrip(p2, 25 * 3600_000);
  await p2.reload();
  await expect(tid(p2, 'home-voice')).toBeVisible();
  await expect(tid(p2, 'stale-trip')).toHaveCount(0);
  expect(await logOf(p2)).toContain('state:resume-drop');
});

test('reg M2 AC 49: hooks are change-only and carry no coordinates, place names or search text', async ({ page }) => {
  await demo(page);
  await start(page);
  await runUntil(page, 'trip:arrived');
  const log = await logOf(page);
  expect(log.filter((l) => /\b1\.3\d{2,}|103\.\d{2,}|Tan Tock|tan tock|Toa Payoh/i.test(l))).toEqual([]);
  for (let i = 1; i < log.length; i++) if (/^(follow|pocket|state):/.test(log[i]!)) expect(log[i] === log[i - 1], `${log[i]} repeated`).toBe(false);
  for (const l of ['wakelock:on', 'alert:next', 'alert:now', 'cue:arrived_destination']) expect(log).toContain(l);
});
