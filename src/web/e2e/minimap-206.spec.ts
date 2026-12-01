/**
 * 2.0.6 mini map on walk steps (Director 2026-12-01): present on walk steps only, absent on bus/train steps and at
 * text size 200 %; heading-up (bearing follows the compass, ~10 updates/s at most); a tap opens 看地图; created at its
 * target camera (no tile coarser than z16); one MapLibre instance across steps; never pushes 再说一遍 / 上一步 / 下一步
 * below the fold at 100 % and 150 % on 360×740 and 390×844. Tiles answered 204 (hermetic).
 */
import { expect, test, type Page } from '@playwright/test';
import { hermetic, onboarded } from './util';
import { stableGuidance } from './stable';

test.use({ serviceWorkers: 'block' });

const TTSH = { name: 'Tan Tock Seng Hospital', zh: '陈笃生医院', address: '11 Jalan Tan Tock Seng Singapore 308433', postal: '308433', lat: 1.32135, lng: 103.8465 };
const RAFFLES = { name: 'Raffles Place MRT Station (NS26)', zh: '莱佛士坊地铁站', address: '5 Raffles Place Singapore 048618', postal: '048618', lat: 1.28393, lng: 103.85144 };
const OUT = process.env.MINIMAP_SHOTS; // host-only evidence screenshots (not baselines)

declare const process: { env: Record<string, string | undefined> };

function tileLog(page: Page) {
  const levels: number[] = [];
  page.on('request', (r) => {
    const m = /\/maps\/tiles\/\w+\/(\d+)\/\d+\/\d+\.png$/.exec(r.url());
    if (m) levels.push(Number(m[1]));
  });
  return levels;
}

async function toGuide(page: Page, o: { textSize?: string; lang?: 'zh' | 'en'; motion?: 'on' | 'off'; to?: typeof TTSH } = {}) {
  await hermetic(page);
  await stableGuidance(page, {});
  await onboarded(page, { lang: o.lang ?? 'zh', textSize: o.textSize ?? 'standard', motion: o.motion ?? 'off', theme: 'light' });
  await page.addInitScript((to) => {
    if (!sessionStorage.getItem('howtogo.plan')) sessionStorage.setItem('howtogo.plan', JSON.stringify({ from: null, to, options: [], selected: 0 }));
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: () => Promise.resolve({ release: () => Promise.resolve(), addEventListener() {} }) } });
  }, o.to ?? TTSH);
  await page.goto('/routes?demo=1&demoMs=100000');
  await page.waitForFunction(() => '__howtogo' in window);
  await expect(page.getByTestId('route-card')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('go-this-way').click();
  await expect(page.getByTestId('stepcard')).toBeVisible();
}

const fakeStep = (page: Page) => page.evaluate(() => (window as any).__howtogo.platform.fake.step());
const mini = (page: Page) => page.getByTestId('minimap');
const hook = `document.querySelector('[data-testid=minimap] .mm-host').__howtogoMini`;
const ready = (page: Page) => page.waitForFunction(() => (window as unknown as { __howtogoLog: string[] }).__howtogoLog.some((l) => l.startsWith('minimap:ready')), undefined, { timeout: 20_000 });
const fire = (page: Page, heading: number, n = 25) =>
  page.evaluate(
    async ({ heading, n }) => {
      for (let i = 0; i < n; i++) {
        const e = new Event('deviceorientationabsolute');
        Object.assign(e, { absolute: true, alpha: (360 - heading) % 360, beta: 70, gamma: 0 });
        window.dispatchEvent(e);
        await new Promise((r) => setTimeout(r, 40));
      }
    },
    { heading, n },
  );
const diff = (a: number, b: number) => Math.abs(((((b - a) % 360) + 540) % 360) - 180);

for (const vp of [{ width: 360, height: 740 }, { width: 390, height: 844 }]) {
  for (const ts of ['standard', 'xlarge'] as const) {
    test(`layout ${vp.width}x${vp.height} text ${ts === 'standard' ? 100 : 150}%: 再说一遍 / 上一步 / 下一步 stay above the fold`, async ({ page }) => {
      await page.setViewportSize(vp);
      await toGuide(page, { textSize: ts });
      await expect(page.getByTestId('stepcard')).toHaveAttribute('data-kind', 'walk');
      await page.waitForTimeout(600); // fonts + the slot measure
      const r = await page.evaluate(() => {
        const b = (id: string) => document.querySelector(`[data-testid=${id}]`)!.getBoundingClientRect().bottom;
        const m = document.querySelector<HTMLElement>('[data-testid=minimap]');
        return { again: b('again'), prev: b('prev'), next: b('next'), h: m ? m.getBoundingClientRect().height : -1, vh: innerHeight };
      });
      const note = `${vp.width}x${vp.height} ${ts}: mini map ${Math.round(r.h)} px, Next bottom ${Math.round(r.next)} / ${r.vh}`;
      test.info().annotations.push({ type: 'layout', description: note });
      console.log(`[layout] ${note}`);
      if (OUT) await page.screenshot({ path: `${OUT}/walk-${vp.width}x${vp.height}-${ts}.png` });
      for (const k of ['again', 'prev', 'next'] as const) expect(r[k], `${k} ${note}`).toBeLessThanOrEqual(r.vh);
      expect(r.h === 0 || r.h >= 96, note).toBe(true);
      if (ts === 'standard') expect(r.h, note).toBeGreaterThanOrEqual(96);
    });
  }
}

for (const [name, to, ride] of [['bus', TTSH, /bus/], ['train', RAFFLES, /train/]] as const)
test(`present on walk steps, absent on ${name} steps; one MapLibre instance across steps`, async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await toGuide(page, { to });
  await expect(mini(page)).toBeVisible();
  await ready(page);
  const seen: string[] = [];
  for (let i = 0; i < 14; i++) {
    const card = page.getByTestId('stepcard');
    if (!(await card.isVisible())) break;
    const kind = (await card.getAttribute('data-kind'))!;
    const has = await mini(page).count();
    seen.push(`${kind}:${has}`);
    expect(has, `${kind}`).toBe(kind === 'walk' || kind === 'last-walk' ? 1 : 0);
    const n = await page.getAttribute('[data-testid=guide]', 'data-step');
    await page.getByTestId('next').click();
    const moved = await page.waitForFunction((n) => document.querySelector('[data-testid=guide]')?.getAttribute('data-step') !== n, n, { timeout: 3000 }).then(() => true, () => false);
    if (!moved) break;
  }
  console.log(`[steps] ${seen.join(' ')}`);
  expect(seen.some((s) => ride.test(s.split(':')[0]!))).toBe(true);
  const creates = (await page.evaluate(() => (window as unknown as { __howtogoLog: string[] }).__howtogoLog.filter((l) => l.startsWith('minimap:create')))) as string[];
  expect(creates).toEqual(['minimap:create n=1']);
});

test('absent at text size 200 % (看地图 stays)', async ({ page }) => {
  await toGuide(page, { textSize: 'xxlarge' });
  await expect(page.getByTestId('stepcard')).toHaveAttribute('data-kind', 'walk');
  await expect(mini(page)).toHaveCount(0);
  await expect(page.getByTestId('show-map')).toBeAttached();
});

test('heading-up: the bearing follows a simulated compass (gated, throttled); no compass → north-up', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const levels = tileLog(page);
  await toGuide(page);
  await fakeStep(page);
  await ready(page);
  // before any compass sample: north-up (the cone fallback)
  await expect(mini(page)).toHaveAttribute('data-mode', 'north-up');
  await expect.poll(() => page.evaluate(`${hook}.map.getBearing()`)).toBe(0);
  await page.waitForFunction(() => (window as unknown as { __howtogoLog: string[] }).__howtogoLog.includes('heading:watch'), undefined, { timeout: 20_000 });
  for (const h of [90, 200, 330]) {
    await fire(page, h);
    await expect(mini(page)).toHaveAttribute('data-mode', 'heading-up');
    await expect.poll(async () => diff(Number(await mini(page).getAttribute('data-bearing')), h), { timeout: 5000, message: `heading ${h}` }).toBeLessThanOrEqual(8);
    await expect.poll(async () => diff((await page.evaluate(`${hook}.map.getBearing()`)) as number, h), { timeout: 5000 }).toBeLessThanOrEqual(8);
  }
  // a 3° wobble is ignored
  const b0 = Number(await mini(page).getAttribute('data-bearing'));
  await fire(page, b0 + 3, 8);
  await page.waitForTimeout(300);
  expect(Number(await mini(page).getAttribute('data-bearing'))).toBe(b0);
  // a fast turn (a sample every ~16 ms, 6°/sample) is throttled to ~10 camera updates a second
  const v0 = (await page.evaluate(`${hook}.views()`)) as number;
  const ms = (await page.evaluate(async () => {
    const t0 = performance.now();
    for (let i = 0; i < 60; i++) {
      const e = new Event('deviceorientationabsolute');
      Object.assign(e, { absolute: true, alpha: (360 - i * 6 + 3600) % 360, beta: 70, gamma: 0 });
      window.dispatchEvent(e);
      await new Promise((r) => setTimeout(r, 16));
    }
    await new Promise((r) => setTimeout(r, 300));
    return performance.now() - t0;
  })) as number;
  const dv = ((await page.evaluate(`${hook}.views()`)) as number) - v0;
  const rate = dv / (ms / 1000);
  console.log(`[throttle] ${dv} camera updates for 60 compass samples (6°/sample) in ${(ms / 1000).toFixed(2)} s = ${rate.toFixed(1)}/s`);
  expect(dv).toBeGreaterThan(2);
  expect(rate).toBeLessThanOrEqual(11);
  // the SR label is short and relative ("在你…米")
  await expect(mini(page)).toHaveAttribute('aria-label', /^小地图：.{2,8}在你.{2,4}\s?\d+\s?米$|^小地图：.+就在旁边$/);
  // no tile coarser than z16, ever (created at its target camera)
  expect(levels.length).toBeGreaterThan(0);
  expect(levels.filter((z) => z < 16)).toEqual([]);
});

test('tap opens 看地图; the mini map pauses under it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await toGuide(page);
  await ready(page);
  await mini(page).click();
  await expect(page.getByTestId('map-view')).toBeVisible();
  await page.getByTestId('map-close').click();
  await expect(mini(page)).toBeVisible();
});

test('walking (simulated): tile requests per minute', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await toGuide(page);
  await fakeStep(page);
  await ready(page);
  await page.waitForFunction(() => (window as unknown as { __howtogoLog: string[] }).__howtogoLog.includes('heading:watch'), undefined, { timeout: 20_000 });
  await page.waitForTimeout(1500);
  const levels = tileLog(page);
  const t0 = Date.now();
  // 30 s: a fix every 2 s (demo route), a compass sample every 100 ms wandering ±20° around the walk direction
  for (let i = 0; i < 300; i++) {
    if (i % 20 === 0) await fakeStep(page);
    const wobble = 20 * Math.sin(i / 15);
    await page.evaluate((wobble) => {
      // facing the step target (as she walks to it), ±20° of hand wobble
      const g = (window as any).__howtogo.store.trip.value.guidance;
      const p = g.snapped ?? g.fix, t = g.steps[g.stepIndex].end, r = Math.PI / 180;
      const y = Math.sin((t.lng - p.lng) * r) * Math.cos(t.lat * r);
      const x = Math.cos(p.lat * r) * Math.sin(t.lat * r) - Math.sin(p.lat * r) * Math.cos(t.lat * r) * Math.cos((t.lng - p.lng) * r);
      const h = (((Math.atan2(y, x) / r + wobble) % 360) + 360) % 360;
      const e = new Event('deviceorientationabsolute');
      Object.assign(e, { absolute: true, alpha: (360 - h) % 360, beta: 70, gamma: 0 });
      window.dispatchEvent(e);
    }, wobble);
    await page.waitForTimeout(100);
    if (!(await mini(page).count())) break;
  }
  const secs = (Date.now() - t0) / 1000;
  const perMin = Math.round((levels.length / secs) * 60);
  const hist: Record<number, number> = {};
  for (const z of levels) hist[z] = (hist[z] ?? 0) + 1;
  const zoom = await mini(page).getAttribute('data-zoom').catch(() => null);
  const note = `zoom ${zoom}: ${levels.length} tile requests in ${secs.toFixed(0)} s ≈ ${perMin}/min, by level ${JSON.stringify(hist)}`;
  test.info().annotations.push({ type: 'tiles', description: note });
  console.log(`[tiles/min] ${note}`);
  expect(levels.filter((z) => z < 16)).toEqual([]);
});

test('baseline: walk step with the mini map (light, 100 %, zh)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await toGuide(page);
  await ready(page);
  await page.waitForTimeout(800);
  await expect(page).toHaveScreenshot('minimap-206-walk-light-100-zh.png', { mask: [page.locator('.mm-host')] });
});
