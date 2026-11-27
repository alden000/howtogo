/**
 * Creative review 2.0 (creative/redesign/v2/review/REVIEW.md) — the four High (release-blocking) findings,
 * checked at 360×740 and 390×844, text size 200 %, zh, light and dark:
 *   H-1 H12 arrival: 告诉美玲我到了 fits inside its button (no text over 你做得很好, not clipped).
 *   H-2 H6 get off next: 知道了 above the fold; the alert never breaks 下车 across lines; no clipped text.
 *       Director ruling: at 360 @200 % a long stop name on the get-off card MAY wrap to two lines; it must not
 *       be cut off (overflow check) or push 知道了 off screen (fold check). No one-line rule is asserted.
 *   H-3 H6b get off now: 知道了 above the fold; the stop's sign card stands out from the takeover (≥ 3 : 1).
 *   H-4 H5 wait bus: 我上车了 and 再说一遍 above the fold; no clipped text.
 * Expected on dev/2.0-int 276dec7+: FAIL (the 360 cases at least). Expected after the F1 fix round: PASS.
 * Demo platform + stubbed API, voices and clock pinned (QA-87). No network.
 */
import { expect, test, type Page } from '@playwright/test';
import { aboveFold, boot20, CONTACTS, layoutProblems, need, STEP, tid, toGuide, VIEWPORTS, type Boot20 } from './h20';
import { runUntil } from '../m2helpers';

const next = async (page: Page, kind: string, max = 8) => {
  for (let i = 0; i < max; i++) {
    if ((await tid(page, STEP).first().getAttribute('data-kind')) === kind) return;
    await tid(page, 'next').click();
  }
  throw new Error(`no step of kind ${kind}`);
};

/** Text overflow only (clipped / off screen / sideways scroll); spacing findings belong to the AC 71/74 scans. */
const overflow = async (page: Page) => (await layoutProblems(page)).filter((p) => /^(clipped|offscreen|ellipsis|h-scroll)/.test(p));

/** Every line box of the element's own text lies inside the element's border box (± 1 px). */
async function textOutside(page: Page, id: string) {
  return tid(page, id).first().evaluate((el) => {
    const b = el.getBoundingClientRect();
    const out: string[] = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.textContent?.trim()) continue;
      const r = document.createRange();
      r.selectNodeContents(n);
      for (const q of r.getClientRects())
        if (q.left < b.left - 1 || q.right > b.right + 1 || q.top < b.top - 1 || q.bottom > b.bottom + 1)
          out.push(`"${n.textContent.trim().slice(0, 12)}" line ${Math.round(q.left)},${Math.round(q.top)}–${Math.round(q.right)},${Math.round(q.bottom)} outside box ${Math.round(b.left)},${Math.round(b.top)}–${Math.round(b.right)},${Math.round(b.bottom)}`);
    }
    if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) out.push(`scroll ${el.scrollWidth}×${el.scrollHeight} > ${el.clientWidth}×${el.clientHeight}`);
    return out;
  });
}

/** Lines the word occupies inside the scope (1 = kept together). Returns 0 if the word is not found. */
async function linesOf(page: Page, scope: string, word: string) {
  return tid(page, scope).first().evaluate((el, w) => {
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const i = n.textContent?.indexOf(w) ?? -1;
      if (i < 0) continue;
      const r = document.createRange();
      r.setStart(n, i);
      r.setEnd(n, i + w.length);
      return new Set([...r.getClientRects()].filter((q) => q.width > 0).map((q) => Math.round(q.top))).size;
    }
    return 0;
  }, word);
}

/** Contrast of the sign card plate against the closest painted background behind it. */
async function plateContrast(page: Page, scope: string) {
  return tid(page, scope).first().locator('[data-testid=signcard]').first().evaluate((card) => {
    const parse = (s: string) => {
      const m = s.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const p = m[1]!.split(/[ ,/]+/).filter(Boolean).map(Number);
      return { r: p[0]!, g: p[1]!, b: p[2]!, a: p.length > 3 ? p[3]! : 1 };
    };
    const painted = (el: Element | null) => {
      for (let e = el; e; e = e.parentElement) {
        const c = parse(getComputedStyle(e).backgroundColor);
        if (c && c.a > 0.5) return c;
      }
      return { r: 255, g: 255, b: 255, a: 1 };
    };
    // the plate: the largest painted box among the card and its descendants (not the thin pole)
    let plate: ReturnType<typeof parse> = null, area = 0;
    for (const d of [card, ...card.querySelectorAll('*')]) {
      const c = parse(getComputedStyle(d).backgroundColor);
      const r = d.getBoundingClientRect();
      if (c && c.a > 0.5 && r.width * r.height > area) (plate = c), (area = r.width * r.height);
    }
    const behind = painted(card.parentElement);
    const lum = (c: { r: number; g: number; b: number }) => {
      const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
      return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
    };
    const p = plate && plate.a > 0.5 ? plate : behind;
    const L1 = lum(p), L2 = lum(behind);
    return (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
  });
}

const demo = (page: Page, o: Boot20) => boot20(page, { ...o, path: '/?demo=1&demoMs=100000', contacts: CONTACTS });

for (const w of [360, 390] as const)
  for (const theme of ['light', 'dark'] as const) {
    const o: Boot20 = { size: 200, theme, lang: 'zh' };
    test.describe(`Creative Highs @${w} 200 % zh ${theme}`, () => {
      test.use({ viewport: VIEWPORTS[w] });

      test(`H-4 H5 wait bus: 我上车了 and 再说一遍 above the fold, no text overflow @${w} ${theme}`, async ({ page }) => {
        // Demo mock with the live-arrival scenario (M3 AC 39): deterministic, unlike a racing live poll.
        await boot20(page, { ...o, path: '/?demo=1&demoMs=100000&scn=bus:live', contacts: CONTACTS });
        await toGuide(page);
        await next(page, 'wait-bus');
        await expect(tid(page, 'arrchip').first()).not.toHaveAttribute('data-state', 'nodata'); // a live time, not the "no time yet" state
        await page.waitForTimeout(300);
        await aboveFold(page, 'again');
        await aboveFold(page, 'im-on');
        expect(await overflow(page)).toEqual([]);
      });

      test(`H-2 H6 get off next: 知道了 above the fold, 下车 on one line, no text overflow @${w} ${theme}`, async ({ page }) => {
        await demo(page, o);
        await toGuide(page);
        await runUntil(page, 'alert:next');
        await need(page, 'getoff-next');
        await page.waitForTimeout(300);
        await aboveFold(page, 'getoff-ack');
        expect(await linesOf(page, 'getoff-next', '下车'), '下一站下车: 下车 split across lines').toBe(1);
        expect(await overflow(page)).toEqual([]);
      });

      test(`H-3 H6b get off now: 知道了 above the fold, sign card visible on the takeover, no text overflow @${w} ${theme}`, async ({ page }) => {
        await demo(page, o);
        await toGuide(page);
        await runUntil(page, 'alert:now');
        await need(page, 'getoff-now');
        await page.waitForTimeout(300);
        await aboveFold(page, 'getoff-now-ack');
        expect(await plateContrast(page, 'getoff-now'), 'sign card plate vs takeover background ≥ 3 : 1').toBeGreaterThanOrEqual(3);
        expect(await overflow(page)).toEqual([]);
      });

      test(`H-1 H12 arrival: 告诉美玲我到了 fits its button, clear of 你做得很好 @${w} ${theme}`, async ({ page }) => {
        await demo(page, o);
        await toGuide(page);
        await runUntil(page, 'trip:arrived');
        await need(page, 'arrived');
        const tell = await need(page, 'arrived-tell');
        await expect(tell).toContainText('告诉美玲我到了');
        await tell.scrollIntoViewIfNeeded();
        expect(await textOutside(page, 'arrived-tell')).toEqual([]);
        const [b, wd] = await Promise.all([tell.boundingBox(), tid(page, 'well-done').boundingBox()]);
        expect(b!.height, 'button ≥ 56 px').toBeGreaterThanOrEqual(55.5);
        expect(b!.x >= -0.5 && b!.x + b!.width <= w + 0.5, 'button inside the screen width').toBe(true);
        const oy = Math.min(b!.y + b!.height, wd!.y + wd!.height) - Math.max(b!.y, wd!.y);
        const ox = Math.min(b!.x + b!.width, wd!.x + wd!.width) - Math.max(b!.x, wd!.x);
        expect(ox > 1 && oy > 1, 'button overlaps 你做得很好').toBe(false);
        expect(await overflow(page)).toEqual([]);
      });
    });
  }

test('H-3b H6b get off now @390 light 100 %: the sign card is not an ink plate on the ink takeover (≥ 3 : 1)', async ({ page }) => {
  await demo(page, { size: 100, theme: 'light', lang: 'zh' });
  await toGuide(page);
  await runUntil(page, 'alert:now');
  await need(page, 'getoff-now');
  await page.waitForTimeout(300);
  expect(await plateContrast(page, 'getoff-now'), 'sign card plate vs takeover background ≥ 3 : 1').toBeGreaterThanOrEqual(3);
});
