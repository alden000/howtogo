/**
 * QA 2.0.6 mini map on walk steps (Director 2026-12-01; dev-log 2.0.6-rc.1), independent of the Developer's
 * src/web/e2e/minimap-206.spec.ts. Release build, every /api stubbed (h20), OneMap tiles answered 204 (no outside calls).
 *  - present at 100 % on 360×740 / 390×844; at 150 % only where there is room (hidden, not squeezed, otherwise);
 *    absent at 200 %; 再说一遍 / 上一步 / 下一步 stay inside the viewport
 *  - present on walk steps, absent on bus and train steps (QA fixture busMrtTransfer: walk, bus, walk, NS, NE, walk)
 *  - heading-up follows a simulated compass; a change under 8° is ignored, a larger one followed
 *  - no compass: north-up, her dot with the GPS-course cone
 *  - tap opens 看地图; pauses (no camera updates) in Pocket view and under a sheet, one catch-up on resume
 *  - opening the step fetches no tile coarser than z16
 * Privacy (owner rules): fixtures only, no personal email, no owner domains/URLs/IPs/hostnames.
 */
import { expect, test, type Page } from '@playwright/test';
import { boot20, routeBody, SIZES, tid, type Pct } from './h20';
import { demo, start, type W } from './reg';

const mini = (page: Page) => tid(page, 'minimap');
const HOOK = `document.querySelector('[data-testid=minimap] .mm-host').__howtogoMini`;
const views = (page: Page) => page.evaluate(`${HOOK}.views()`) as Promise<number>;
const bearing = (page: Page) => page.evaluate(`${HOOK}.map.getBearing()`) as Promise<number>;
const log = (page: Page) => page.evaluate(() => (window as unknown as W).__howtogoLog.slice()) as Promise<string[]>;
/** The map may rest up to the 8° gate plus the compass filter's 3° dead-band away from the true heading (QA-106). */
const TOL = 11;
const diff = (a: number, b: number) => Math.abs(((((b - a) % 360) + 540) % 360) - 180);
const fakeStep = (page: Page) => page.evaluate(() => (window as unknown as W).__howtogo.platform.fake.step());

function tileLog(page: Page) {
  const levels: number[] = [];
  page.on('request', (r) => {
    const m = /\/maps\/tiles\/\w+\/(\d+)\/\d+\/\d+\.png/.exec(r.url());
    if (m) levels.push(Number(m[1]));
  });
  return levels;
}

async function ready(page: Page) {
  await page.waitForFunction(() => (window as unknown as W).__howtogoLog.some((l: string) => l.startsWith('minimap:ready')), undefined, { timeout: 20_000 });
}

/**
 * A live compass, as on a phone: a sample every 50 ms at window.__qaHeading (deviceorientationabsolute alpha a →
 * heading (360 − a) mod 360). Keeps sending, so the 2 s compass-silence fallback (north-up) never fires mid-check.
 * `fire` points it at `heading` and waits `ms` for the smoothing filter.
 */
const fire = (page: Page, heading: number, ms = 900) =>
  page.evaluate(
    async ({ heading, ms }) => {
      const w = window as unknown as { __qaHeading?: number; __qaCompass?: number };
      w.__qaHeading = heading;
      if (!w.__qaCompass)
        w.__qaCompass = window.setInterval(() => {
          const e = new Event('deviceorientationabsolute');
          Object.assign(e, { absolute: true, alpha: (((360 - (w.__qaHeading ?? 0)) % 360) + 360) % 360, beta: 70, gamma: 0 });
          window.dispatchEvent(e);
        }, 50);
      await new Promise((r) => setTimeout(r, ms));
    },
    { heading, ms },
  );

async function guide(page: Page, o: { size?: Pct; vp?: { width: number; height: number }; route?: 'toaPayohToTTSH' | 'busMrtTransfer' } = {}) {
  if (o.vp) await page.setViewportSize(o.vp);
  // the demo platform plans its own route, so a stubbed route (busMrtTransfer) needs the plain platform
  if (o.route) await boot20(page, { size: o.size ?? 100, api: { route: () => ({ status: 200, body: routeBody(o.route!) }) } });
  else await demo(page, { size: o.size ?? 100 });
  await start(page);
  await expect(tid(page, 'stepcard')).toHaveAttribute('data-kind', /walk/);
}

test.describe('2.0.6 mini map: layout', () => {
  for (const vp of [{ width: 360, height: 740 }, { width: 390, height: 844 }]) {
    for (const size of [100, 150, 200] as const) {
      test(`${vp.width}×${vp.height} at ${size} %: ${size === 100 ? 'present' : size === 200 ? 'absent' : 'present only with room'}; 再说一遍/上一步/下一步 visible`, async ({ page }) => {
        await guide(page, { size, vp });
        await page.waitForTimeout(800); // fonts + slot measure
        const r = await page.evaluate(() => {
          const box = (id: string) => document.querySelector(`[data-testid=${id}]`)?.getBoundingClientRect();
          const m = box('minimap');
          return { again: box('again')!, prev: box('prev')!, next: box('next')!, h: m ? m.height : 0, vh: innerHeight, size: document.documentElement.dataset.textSize };
        });
        const note = `${vp.width}x${vp.height} ${size}% (${r.size}): mini map ${Math.round(r.h)} px, 下一步 bottom ${Math.round(r.next.bottom)}/${r.vh}`;
        console.log(`[qa-206 layout] ${note}`);
        test.info().annotations.push({ type: 'layout', description: note });
        expect(r.size).toBe(SIZES[size]);
        // 200 %: no mini map; the walk card is unchanged from 2.0.5 (its 200 % baselines are unchanged), and the
        // above-the-fold rules there are highs.spec's. The mini map rule (再说一遍/上一步/下一步 stay on screen) is 100/150 %.
        if (size !== 200) for (const k of ['again', 'prev', 'next'] as const) {
          expect(r[k].top, `${k} ${note}`).toBeGreaterThanOrEqual(0);
          expect(r[k].bottom, `${k} ${note}`).toBeLessThanOrEqual(r.vh + 0.5);
        }
        if (size === 100) expect(r.h, note).toBeGreaterThanOrEqual(96);
        else if (size === 200) await expect(mini(page)).toHaveCount(0);
        else expect(r.h === 0 || r.h >= 96, `hidden or ≥ 96 px, never squeezed: ${note}`).toBe(true);
        if (size === 200) await expect(tid(page, 'show-map')).toBeAttached();
      });
    }
  }
});

test('present on walk steps, absent on bus and train steps; one MapLibre instance', async ({ page }) => {
  test.setTimeout(90_000);
  await guide(page, { route: 'busMrtTransfer' });
  await expect(mini(page)).toBeVisible();
  await ready(page);
  const seen: string[] = [];
  for (let i = 0; i < 16; i++) {
    const card = tid(page, 'stepcard');
    if (!(await card.isVisible())) break;
    const kind = (await card.getAttribute('data-kind'))!;
    await page.waitForTimeout(150);
    const has = await mini(page).count();
    seen.push(`${kind}:${has}`);
    expect(has, `${kind} (${seen.join(' ')})`).toBe(/^(walk|last-walk)$/.test(kind) ? 1 : 0);
    const before = await tid(page, 'step-no').first().innerText().catch(() => '');
    if (!(await tid(page, 'next').isVisible().catch(() => false))) break;
    await tid(page, 'next').click();
    const moved = await expect
      .poll(() => tid(page, 'step-no').first().innerText().catch(() => before), { timeout: 3000 })
      .not.toBe(before)
      .then(() => true, () => false);
    if (!moved) break;
  }
  console.log(`[qa-206 steps] ${seen.join(' ')}`);
  expect(seen.some((s) => /^(wait|ride)-bus:0$/.test(s)), seen.join(' ')).toBe(true);
  expect(seen.some((s) => /^(wait|ride)-train:0$/.test(s)), seen.join(' ')).toBe(true);
  expect(seen.filter((s) => /walk:1$/.test(s)).length).toBeGreaterThanOrEqual(2);
  expect((await log(page)).filter((l) => l.startsWith('minimap:create'))).toEqual(['minimap:create n=1']);
});

test('no compass → north-up with the cone; heading-up follows the compass and ignores changes under 8°', async ({ page }) => {
  test.setTimeout(90_000);
  const levels = tileLog(page);
  await guide(page);
  await ready(page);
  // opening the step: nothing coarser than z16
  await page.waitForTimeout(800);
  expect(levels.length, 'tiles requested on open').toBeGreaterThan(0);
  expect(levels.filter((z) => z < 16), `levels on open ${JSON.stringify(levels)}`).toEqual([]);

  // no compass sample yet: north-up; walk a few fixes so there is a GPS course → the cone
  for (let i = 0; i < 4; i++) await fakeStep(page);
  await expect(mini(page)).toHaveAttribute('data-mode', 'north-up');
  await expect.poll(() => bearing(page)).toBe(0);
  await expect(page.locator('[data-testid=minimap] .mm-me')).toHaveClass(/\bcone\b/, { timeout: 8000 });

  await page.waitForFunction(() => (window as unknown as W).__howtogoLog.includes('heading:watch'), undefined, { timeout: 20_000 });
  for (const h of [90, 200, 330]) {
    await fire(page, h);
    await expect(mini(page)).toHaveAttribute('data-mode', 'heading-up');
    await expect(page.locator('[data-testid=minimap] .mm-me')).toHaveClass(/\bup\b/);
    // heading-up: map bearing = compass heading
    const ok = await expect.poll(async () => diff(await bearing(page), h), { timeout: 5000 }).toBeLessThanOrEqual(TOL).then(() => true, () => false);
    if (!ok) {
      const d = { attr: await mini(page).getAttribute('data-bearing'), mode: await mini(page).getAttribute('data-mode'), map: await bearing(page), views: await views(page), log: (await log(page)).slice(-25) };
      console.log(`[qa-206 heading ${h} FAIL] ${JSON.stringify(d)}`);
    }
    expect(ok, `heading ${h}`).toBe(true);
  }
  // under 8°: 5° and 7° turns are ignored
  await page.waitForTimeout(400);
  const b0 = Number(await mini(page).getAttribute('data-bearing'));
  const v0 = await views(page);
  for (const d of [5, 7]) {
    await fire(page, b0 + d, 700);
    await page.waitForTimeout(400);
    expect(Number(await mini(page).getAttribute('data-bearing')), `+${d}° ignored`).toBe(b0);
  }
  const v1 = await views(page);
  console.log(`[qa-206 gate] bearing ${b0}, camera updates during +5°/+7°: ${v1 - v0}`);
  // 15° is followed
  await fire(page, b0 + 15);
  await expect.poll(async () => diff(Number(await mini(page).getAttribute('data-bearing')), b0 + 15), { timeout: 3000 }).toBeLessThanOrEqual(TOL);
  expect(Number(await mini(page).getAttribute('data-bearing'))).not.toBe(b0);
  expect(levels.filter((z) => z < 16)).toEqual([]);
});

test('tap opens 看地图 and returns to the step', async ({ page }) => {
  await guide(page);
  await ready(page);
  await mini(page).click();
  await expect(tid(page, 'map-view')).toBeVisible();
  await tid(page, 'map-close').click();
  await expect(mini(page)).toBeVisible();
});

test('pauses in Pocket view and under a sheet (no camera updates), one catch-up on resume', async ({ page }) => {
  test.setTimeout(90_000);
  await guide(page);
  await ready(page);
  await page.waitForFunction(() => (window as unknown as W).__howtogoLog.includes('heading:watch'), undefined, { timeout: 20_000 });
  await fire(page, 90);
  await expect.poll(async () => diff(await bearing(page), 90), { timeout: 5000 }).toBeLessThanOrEqual(TOL);
  await page.waitForTimeout(400);

  // Pocket view
  await tid(page, 'pocket').click();
  await expect(tid(page, 'pocket-view')).toBeVisible();
  let v0 = await views(page);
  await fire(page, 200, 1200);
  await fakeStep(page);
  await page.waitForTimeout(400);
  expect(await views(page), 'camera updates in Pocket view').toBe(v0);
  expect(diff(await bearing(page), 90), 'bearing unchanged in Pocket view').toBeLessThanOrEqual(TOL);
  await tid(page, 'pocket-view').click();
  await expect(mini(page)).toBeVisible();
  await expect.poll(async () => diff(await bearing(page), 200), { timeout: 5000, message: 'catch-up after Pocket' }).toBeLessThanOrEqual(TOL);

  // a sheet (help)
  await page.waitForTimeout(400);
  await tid(page, 'bar-help').click();
  await expect(tid(page, 'sheet-help')).toBeVisible();
  v0 = await views(page);
  await fire(page, 320, 1200);
  await page.waitForTimeout(400);
  expect(await views(page), 'camera updates under the help sheet').toBe(v0);
  await tid(page, 'sheet-close').click();
  await expect(tid(page, 'sheet-help')).toHaveCount(0);
  await expect.poll(async () => diff(await bearing(page), 320), { timeout: 5000, message: 'catch-up after the sheet' }).toBeLessThanOrEqual(TOL);
});
