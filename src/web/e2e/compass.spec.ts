/**
 * 1.2.1 compass fix: H5 heading cone + heading-up camera driven by real deviceorientationabsolute events
 * (the demo platform uses the web compass). Owner report: the compass did not follow the phone turning.
 */
import { expect, test, type Page } from '@playwright/test';
import { hermetic, onboarded } from './util';

test.use({ serviceWorkers: 'block' });

type MapHook = { cone(): number | null; turns(): number };

const TTSH = { name: 'Tan Tock Seng Hospital', zh: '陈笃生医院', address: '11 Jalan Tan Tock Seng Singapore 308433', postal: '308433', lat: 1.32135, lng: 103.8465 };

/** 2.0: H3 (seeded plan) → 就走这条 → 看地图 (the follow-me map is a full-screen view on demand). */
async function toGuide(page: Page) {
  await hermetic(page);
  await onboarded(page, { motion: 'on' });
  await page.addInitScript((to) => sessionStorage.getItem('howtogo.plan') || sessionStorage.setItem('howtogo.plan', JSON.stringify({ from: null, to, options: [], selected: 0 })), TTSH);
  await page.goto('/routes?demo=1&demoMs=100000');
  await page.waitForFunction(() => '__howtogo' in window);
  await page.getByTestId('go-this-way').click();
  await expect(page.getByTestId('stepcard')).toBeVisible();
  // a first fix for the puck
  await page.evaluate(() => (window as unknown as { __howtogo: { platform: { fake: { step(): boolean } } } }).__howtogo.platform.fake.step());
  await page.getByTestId('show-map').click();
  await page.waitForFunction(() => !!(document.querySelector('.b-map [data-testid=map]') as unknown as { __howtogoMap?: unknown })?.__howtogoMap);
  // QA-94: the compass listener is attached lazily (its maths is a lazy chunk); under load, events fired before it
  // are lost. Wait for the runtime's 'heading:watch' line — readiness only, every assertion below is unchanged.
  await page.waitForFunction(() => (window as unknown as { __howtogoLog: string[] }).__howtogoLog.includes('heading:watch'), undefined, { timeout: 20_000 });
}

/** GPS course the map may show without a compass (AC 14: moving > 1 m/s), else null. */
const courseOf = (page: Page) =>
  page.evaluate(() => {
    const fix = (window as unknown as { __howtogo: { store: { trip: { value: { guidance: { fix?: { heading?: number; speed?: number } } } } } } }).__howtogo.store.trip.value.guidance.fix;
    return fix && (fix.speed ?? 0) > 1 && typeof fix.heading === 'number' ? fix.heading : null;
  });

const diff = (a: number, b: number) => Math.abs(((((b - a) % 360) + 540) % 360) - 180);

test('cone follows a slow 90° phone turn within 300 ms; the camera turns in a few steps, not on every sample', async ({ page }) => {
  await toGuide(page);
  // No compass yet (desktop): no compass direction — the GPS course while the demo fix moves, else the plain dot.
  const coneNow = () => page.evaluate(() => (document.querySelector('.b-map [data-testid=map]') as unknown as { __howtogoMap: MapHook }).__howtogoMap.cone());
  await expect
    .poll(async () => {
      const [course, cone] = [await courseOf(page), await coneNow()];
      return course === null ? cone === null : cone !== null && diff(cone, course) < 1;
    }, { timeout: 15_000 }) // QA-94: the silent-compass watchdog (2 s + 500 ms tick) runs late on a loaded host
    .toBe(true);
  const cone0 = await coneNow();

  const r = await page.evaluate(async () => {
    const hook = (document.querySelector('.b-map [data-testid=map]') as unknown as { __howtogoMap: MapHook }).__howtogoMap;
    const fire = (alpha: number, absolute = true) => {
      const e = new Event(absolute ? 'deviceorientationabsolute' : 'deviceorientation');
      // Phone held up to read the map: beta 70°. Heading = 360 − alpha.
      Object.assign(e, { absolute, alpha, beta: 70, gamma: 0 });
      window.dispatchEvent(e);
    };
    const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));
    // A relative (non-absolute) event points anywhere: ignored.
    fire(200, false);
    await wait(100);
    const relCone = hook.cone();
    // Hold still facing north for 0.5 s.
    for (let t = 0; t < 500; t += 16) {
      fire(0);
      await wait(16);
    }
    const startCone = hook.cone();
    const turns0 = hook.turns();
    // Slow 90° turn to the west over 3 s (alpha 0 → 90 ⇒ heading 360 → 270), ~60 Hz.
    const t0 = performance.now();
    let maxLag = 0;
    for (;;) {
      const k = Math.min(1, (performance.now() - t0) / 3000);
      fire(90 * k);
      await wait(16);
      const want = (360 - 90 * k) % 360;
      const c = hook.cone();
      if (c !== null && k > 0.1) maxLag = Math.max(maxLag, Math.abs(((((want - c) % 360) + 540) % 360) - 180));
      if (k >= 1) break;
    }
    // Keep reporting the final direction for 300 ms.
    const t1 = performance.now();
    while (performance.now() - t1 < 300) {
      fire(90);
      await wait(16);
    }
    return { relCone, startCone, endCone: hook.cone(), maxLag, turns: hook.turns() - turns0 };
  });

  // the relative event changed nothing
  expect(r.relCone).toBe(cone0);
  expect(r.startCone).not.toBeNull();
  expect(diff(r.startCone!, 0)).toBeLessThanOrEqual(3);
  // within 300 ms of the end of the turn the cone points west (dead-band 3°)
  expect(diff(r.endCone!, 270)).toBeLessThanOrEqual(4);
  // during the turn the cone never trails by more than ~one smoothing step
  expect(r.maxLag).toBeLessThan(20);
  // the camera turned in ≥ 10° steps (90° → ≤ 9 turns, plus the catch-up), never once per sample (~180 samples)
  expect(r.turns).toBeGreaterThanOrEqual(3);
  expect(r.turns).toBeLessThanOrEqual(11);
  // and the map bearing followed: heading-up ≈ 270°
  await expect
    .poll(async () => page.evaluate(() => (document.querySelector('.b-map [data-testid=map]') as unknown as { __howtogoMap: { map: { getBearing(): number } } }).__howtogoMap.map.getBearing()))
    .toBeLessThan(-80);
});

test('compass goes silent → compass cone dropped after 2 s (GPS course or plain dot, never a stale direction)', async ({ page }) => {
  await toGuide(page);
  const r = await page.evaluate(async () => {
    const hook = (document.querySelector('.b-map [data-testid=map]') as unknown as { __howtogoMap: MapHook }).__howtogoMap;
    const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));
    for (let t = 0; t < 300; t += 16) {
      const e = new Event('deviceorientationabsolute');
      Object.assign(e, { absolute: true, alpha: 45, beta: 60, gamma: 0 });
      window.dispatchEvent(e);
      await wait(16);
    }
    const live = hook.cone();
    await wait(2700);
    const fix = (window as unknown as { __howtogo: { store: { trip: { value: { guidance: { fix?: { heading?: number; speed?: number } } } } } } }).__howtogo.store.trip.value.guidance.fix;
    return { live, after: hook.cone(), course: fix && (fix.speed ?? 0) > 1 && typeof fix.heading === 'number' ? fix.heading : null };
  });
  // compass: alpha 45 ⇒ 315°
  expect(diff(r.live!, 315)).toBeLessThanOrEqual(4);
  // silent compass: no compass direction any more — only the GPS course while moving (AC 14), else plain dot
  if (r.course === null) expect(r.after).toBeNull();
  else expect(diff(r.after!, r.course)).toBeLessThan(1);
});

test('2.0 heading arrow on the walk step: only while the compass is reliable (OQ4), hidden when it goes silent', async ({ page }) => {
  await toGuide(page);
  await page.getByTestId('map-close').click();
  // motion on (reduce motion hides the arrow, §H5 heading row)
  await page.evaluate(() => (window as unknown as { __howtogo: { store: { updateSettings(p: object): void } } }).__howtogo.store.updateSettings({ motion: 'off' }));
  // walking (a still phone hides the arrow): a few demo fixes
  await page.evaluate(() => {
    const f = (window as unknown as { __howtogo: { platform: { fake: { step(): boolean } } } }).__howtogo.platform.fake;
    for (let i = 0; i < 6; i++) f.step();
  });
  const fire = (alpha: number) =>
    page.evaluate(async (a) => {
      for (let t = 0; t < 300; t += 16) {
        const e = new Event('deviceorientationabsolute');
        Object.assign(e, { absolute: true, alpha: a, beta: 60, gamma: 0 });
        window.dispatchEvent(e);
        await new Promise((r) => setTimeout(r, 16));
      }
    }, alpha);
  await fire(45);
  await expect(page.getByTestId('stepcard').getByTestId('compass')).toBeVisible();
  await page.waitForTimeout(2700);
  await expect(page.getByTestId('compass')).toHaveCount(0);
});
