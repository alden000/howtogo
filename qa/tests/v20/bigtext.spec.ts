/** M7 AC 74 (+ AC 7/17/19/28/34/47/51/57 fold rules, AC 71 targets): 85/100/150/200 % × 360×740 / 390×844.
 * Per screen and size: no horizontal scroll, no clipped/overlapping text or controls, targets ≥ 56 px (8 px apart),
 * heroes ≥ 80 / call ≥ 96, the screen's main action fully above the fold, big-text root at ≥ 150 %. */
import { expect, test } from '@playwright/test';
import { aboveFold, bigText, heroProblems, layoutProblems, noHScroll, VIEWPORTS, type Pct } from './h20';
import { SCREENS } from './screens';

const PCTS: Pct[] = [85, 100, 150, 200];
for (const s of SCREENS)
  for (const w of [360, 390] as const)
    for (const pct of PCTS)
      test(`M7 AC 74 big text · ${s.name} · ${w} · ${pct} %`, async ({ page }) => {
        await page.setViewportSize(VIEWPORTS[w]);
        await s.go(page, { size: pct });
        await page.evaluate(() => document.fonts.ready);
        if (!s.name.startsWith('H10')) expect(await bigText(page), 'big-text root class').toBe(pct >= 150);
        await noHScroll(page);
        for (const id of [...s.fold, ...(w === 390 ? (s.fold390 ?? []) : [])]) await aboveFold(page, id);
        expect([...(await layoutProblems(page)), ...(await heroProblems(page))]).toEqual([]);
      });

test.describe('M7 AC 74 400 % zoom', () => {
  // Several boots in one page: the service worker installed by the first boot would answer /api past page.route.
  test.use({ serviceWorkers: 'block' });
  test('M7 AC 74 400 % zoom (320 CSS px) reflows without horizontal scroll', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    for (const s of SCREENS.slice(0, 5)) {
      await s.go(page, { size: 200 });
      await noHScroll(page);
      await page.unroute('**/api/**');
    }
  });
});
