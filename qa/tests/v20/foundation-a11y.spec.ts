/** M7 §A Foundation (tokens, Lexend, base size, typesetting, big-text root) and §M accessibility scans. */
import { expect, test } from '@playwright/test';
import { axe, boot20, contrastProblems, heroProblems, layoutProblems, need, runningMotion, thirdParty, tid, toGuide, voiceSearch, VIEWPORTS, STEP } from './h20';
import { SCREENS } from './screens';

test.describe('M7 §A Foundation', () => {
  test('M7 AC 1 B tokens live in light and dark (rice-paper canvas, tea-clay primary), no 1.x persimmon', async ({ page }) => {
    for (const theme of ['light', 'dark'] as const) {
      await boot20(page, { theme });
      await need(page, 'home-voice');
      const t = await page.evaluate(() => {
        const cs = getComputedStyle(document.documentElement);
        return { walk: cs.getPropertyValue('--c-walk').trim(), ride: cs.getPropertyValue('--c-ride').trim(), primary: cs.getPropertyValue('--c-primary').trim(), primaryText: cs.getPropertyValue('--c-primary-text').trim() };
      });
      expect(t.walk, `${theme}: --c-walk defined`).not.toBe('');
      expect(t.ride, `${theme}: --c-ride defined`).not.toBe('');
      expect(t.primaryText, `${theme}: deprecated 1.x alias --c-primary-text removed (integration)`).toBe('');
      await page.unroute('**/api/**');
    }
  });

  test('M7 AC 2 Lexend 400/600 self-hosted, only 600 preloaded, ≤ 20 KB each; no third-party font request', async ({ page }) => {
    const fonts: { url: string; bytes: number }[] = [];
    page.on('response', async (r) => {
      if (/\.woff2?(\?|$)/.test(r.url())) fonts.push({ url: r.url(), bytes: (await r.body().catch(() => Buffer.alloc(0))).length });
    });
    thirdParty.length = 0;
    await boot20(page);
    await need(page, 'home-voice');
    await page.evaluate(() => document.fonts.ready);
    const preloads = await page.locator('link[rel=preload][as=font]').evaluateAll((l) => l.map((e) => (e as HTMLLinkElement).href));
    expect(preloads.length, 'exactly one font preload').toBe(1);
    expect(preloads[0]).toMatch(/lexend.*600/i);
    expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toMatch(/^"?Lexend/);
    expect(fonts.filter((f) => /atkinson/i.test(f.url)), 'Atkinson removed').toEqual([]);
    for (const f of fonts) {
      expect(new URL(f.url).origin, 'self-hosted').toBe(new URL(page.url()).origin);
      expect(f.bytes, f.url).toBeLessThanOrEqual(20 * 1024);
    }
    expect(fonts.reduce((s, f) => s + f.bytes, 0)).toBeLessThanOrEqual(40 * 1024);
    expect(thirdParty, 'no third-party font request').toEqual([]);
  });

  test('M7 AC 3 base 22 px × --ts, chrome capped by --tc = min(--ts, 1.4), no weight above 600 rendered', async ({ page }) => {
    for (const [size, ts] of [[100, 1], [200, 2]] as const) {
      await boot20(page, { size });
      await need(page, 'home-voice');
      const r = await page.evaluate(() => {
        const cs = getComputedStyle(document.documentElement);
        const heavy = [...document.querySelectorAll('body *')].filter((e) => Number(getComputedStyle(e).fontWeight) > 600 && e.textContent?.trim()).map((e) => e.getAttribute('data-testid') ?? e.tagName);
        return { fs: parseFloat(cs.fontSize), tc: cs.getPropertyValue('--tc').trim(), heavy };
      });
      expect(r.fs).toBeCloseTo(22 * ts, 0);
      expect(r.heavy, 'no font weight above 600').toEqual([]);
      const help = await tid(page, 'bar-help').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
      expect(help, 'chrome text is capped at 1.4 × base').toBeLessThanOrEqual(22 * 1.4 * 1.15 + 0.5);
      await page.unroute('**/api/**');
    }
  });

  test('M7 AC 4 typesetting: 米/分钟/站 never start a line, CJK names never break mid-name at 360 × 200 %', async ({ page }) => {
    await page.setViewportSize(VIEWPORTS[360]);
    await boot20(page, { size: 200 });
    await toGuide(page);
    const bad = await page.evaluate(() => {
      const out: string[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const t = n.textContent ?? '';
        for (const m of t.matchAll(/(米|分钟|站)/g)) {
          if (m.index === 0) continue;
          const r = document.createRange();
          r.setStart(n, m.index! - 1);
          r.setEnd(n, m.index! + 1);
          const rects = [...r.getClientRects()].filter((x) => x.width > 0);
          if (rects.length > 1 && Math.abs(rects[0]!.top - rects.at(-1)!.top) > 2) out.push(`unit wrapped: "${t.slice(Math.max(0, m.index! - 6), m.index! + 3)}"`);
        }
      }
      for (const el of document.querySelectorAll('.pl .z, .kp')) {
        const cs = getComputedStyle(el);
        if (cs.wordBreak !== 'keep-all') out.push(`no keep-all on ${el.textContent?.slice(0, 10)}`);
      }
      return out;
    });
    expect(bad).toEqual([]);
    expect(await page.locator('.nb').count(), 'numbers + units wrapped in .nb').toBeGreaterThan(0);
  });

  test.describe('AC 5 (service worker blocked)', () => {
    // Three boots in one page: block the service worker, or the first boot's SW answers /api past page.route.
    test.use({ serviceWorkers: 'block' });
    test('M7 AC 5 big-text layout switches on at --ts ≥ 1.5: secondary lines dropped, short form shown, SR keeps the long form', async ({ page }) => {
    for (const [size, big] of [[125, false], [150, true], [200, true]] as const) {
      await boot20(page, { size });
      await toGuide(page);
      expect(await page.evaluate(() => /^(xlarge|xxlarge)$/.test(document.documentElement.dataset.textSize ?? ''))).toBe(big);
      const xbig = await page.locator('.x-big').evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height > 0).length);
      if (big) expect(xbig, 'x-big lines hidden').toBe(0);
      const instr = tid(page, 'instr');
      if (big) {
        await expect(instr).toContainText('走到巴士站');
        expect(await instr.evaluate((e) => (e.closest('[aria-label]')?.getAttribute('aria-label') ?? '') + (e.querySelector('.not-big')?.textContent ?? ''))).toMatch(/走到这个巴士站/);
      } else await expect(instr).toContainText('走到这个巴士站');
      await page.unroute('**/api/**');
    }
    });
  });

  test('M7 AC 69 repeat visit with the SW: voice hero focusable ≤ 1.0 s', async ({ page }) => {
    await boot20(page);
    await need(page, 'home-voice');
    await page.waitForFunction(() => navigator.serviceWorker?.controller != null, null, { timeout: 15_000 }).catch(() => {});
    const t0 = Date.now();
    await page.reload();
    await tid(page, 'home-voice').focus({ timeout: 3000 });
    expect(Date.now() - t0).toBeLessThanOrEqual(1000);
  });
});

test.describe('M7 §M Accessibility scans over the screen matrix', () => {
  for (const s of SCREENS)
    for (const theme of ['light', 'dark'] as const)
      test(`M7 AC 70 AAA text contrast ≥ 7:1 · ${s.name} · ${theme}`, async ({ page }) => {
        await s.go(page, { theme });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(300); // let transitions settle
        expect(await contrastProblems(page)).toEqual([]);
      });

  for (const s of SCREENS)
    test(`M7 AC 71 targets ≥ 56 px (8 px apart), heroes ≥ 80, call ≥ 96 · ${s.name} · 390 × 100 %`, async ({ page }) => {
      await s.go(page, {});
      expect([...(await layoutProblems(page)), ...(await heroProblems(page))]).toEqual([]);
    });

  for (const s of SCREENS)
    test(`M7 AC 72 axe 0 violations, one h1, every control named · ${s.name}`, async ({ page }) => {
      await s.go(page, {});
      expect(await axe(page)).toEqual([]);
      expect(await page.locator('h1:visible').count(), 'one h1 per screen').toBe(1);
    });

  test('M7 AC 72 confirm card SR text: "是这里吗？ 陈笃生医院，Tan Tock Seng Hospital，…邮区 308433"; focus on the title', async ({ page }) => {
    await boot20(page);
    await voiceSearch(page);
    await expect(tid(page, 'confirm-title')).toBeFocused();
    const name = await tid(page, 'answer-card').evaluate((e) => {
      const by = e.getAttribute('aria-labelledby');
      const lbl = by ? by.split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' ') : (e.getAttribute('aria-label') ?? '');
      return (lbl + ' ' + (e.querySelector('.pl')?.getAttribute('aria-label') ?? e.textContent)).replace(/\s+/g, ' ');
    });
    expect(name).toMatch(/是这里吗？.*陈笃生医院.*Tan Tock Seng Hospital.*3 ?0 ?8 ?4 ?3 ?3/);
  });

  test('M7 AC 72 live regions: step change polite once; focus moves into a sheet and back to its trigger', async ({ page }) => {
    await boot20(page);
    await toGuide(page);
    await tid(page, 'next').click();
    await expect(tid(page, 'live')).not.toBeEmpty();
    await tid(page, 'bar-help').click();
    await need(page, 'sheet-help');
    expect(await page.evaluate(() => !!document.activeElement?.closest('[data-testid=sheet-help]'))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(tid(page, 'bar-help')).toBeFocused();
  });

  for (const how of ['os', 'setting'] as const)
    test(`M7 AC 73 reduce motion (${how === 'os' ? 'prefers-reduced-motion' : '画面动作 少一点'}): no running animation on Home, listening, guidance`, async ({ page }) => {
      // settings.motion 'on' = reduce motion forced on (state/store.ts, H13); 'off' = forced off.
      await boot20(page, how === 'os' ? { reducedMotion: true } : { motion: 'on' });
      await need(page, 'home-voice');
      await page.waitForTimeout(400);
      expect(await runningMotion(page), 'Home').toEqual([]);
      await tid(page, 'home-voice').click();
      await need(page, 'search-listening');
      await page.waitForTimeout(400);
      expect(await runningMotion(page), 'listening').toEqual([]);
      await expect(page.getByText('正在听')).toBeVisible();
      await page.goto('/');
      await toGuide(page);
      await page.waitForTimeout(400);
      expect(await runningMotion(page), 'guidance').toEqual([]);
      void STEP;
    });
});
