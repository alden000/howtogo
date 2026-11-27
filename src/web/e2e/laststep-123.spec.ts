/**
 * 1.2.3 (Creative audit, High): on the last walking step the saffron `.stepicon.arrive` picked up the arrival
 * screen's bare `.arrive{flex:1;padding…}` rule, so the icon stretched to about half the step card and the
 * instruction broke mid-word ("Toc/k") even at 100 % en. The arrival rules are now scoped to `main.arrive`.
 * Geometry on the last walk step at 100 % / 200 % zh / en: the icon keeps its 72 px token box and the
 * instruction column keeps ≥ 55 % of the card width. Demo platform + mock API (no network).
 */
import { expect, test, type Page } from '@playwright/test';
import { hermetic, onboarded } from './util';

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });

type W = Window & { __howtogo: any; __howtogoLog: string[] };

async function lastWalkStep(page: Page, lang: 'zh' | 'en', size: 100 | 200) {
  await hermetic(page);
  await onboarded(page, { lang, textSize: size === 200 ? 'xxlarge' : 'standard', motion: 'on' });
  await page.goto('/?demo=1&demoMs=100000');
  await page.waitForFunction(() => '__howtogo' in window);
  await page.waitForFunction(() => (window as unknown as W).__howtogoLog?.includes('loc:ok'));
  await page.evaluate(() => (window as unknown as W).__howtogo.platform.fake.setPermission('denied'));
  await page.getByTestId('to-field').click();
  await page.getByTestId('search-input').fill('tan tock');
  await page.getByTestId('search-result-0').click();
  await page.getByTestId('route-option-0').click();
  await page.getByTestId('start-guide').click();
  await expect(page.getByTestId('guide')).toBeVisible();
  // Location off: walk the steps with the manual Next control up to the last one (saffron icon).
  for (let i = 0; i < 40 && !(await page.locator('.stepicon.arrive').count()); i++) await page.getByTestId('step-next').click();
  await expect(page.locator('.stepicon.arrive')).toBeVisible();
}

for (const lang of ['zh', 'en'] as const)
  for (const size of [100, 200] as const)
    test(`last walk step: icon keeps its token size, text keeps its width (${lang} ${size} %)`, async ({ page }) => {
      await lastWalkStep(page, lang, size);
      const g = await page.evaluate(() => {
        const icon = document.querySelector('.stepicon.arrive')!.getBoundingClientRect();
        const tx = document.querySelector('.steprow .steptx')!.getBoundingClientRect();
        const card = document.querySelector('.stepcard')!.getBoundingClientRect();
        return { iw: icon.width, ih: icon.height, tw: tx.width, cw: card.width };
      });
      expect(g.iw, 'icon width = 72 px token').toBeCloseTo(72, 0);
      expect(g.ih, 'icon height = 72 px token').toBeCloseTo(72, 0);
      expect(g.iw, 'icon box ≤ 80 px wide').toBeLessThanOrEqual(80);
      expect(g.tw / g.cw, 'instruction column ≥ 55 % of the card').toBeGreaterThanOrEqual(0.55);
    });
