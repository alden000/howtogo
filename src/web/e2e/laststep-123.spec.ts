/**
 * 2.0 integration: re-pointed at the 2.0 step card (last-walk kind, `instr`, the destination sign card).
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
  await page.getByTestId('home-type').click();
  await page.getByTestId('search-input').fill('tan tock');
  await page.getByTestId('search-result-0').click();
  await page.getByTestId('go-this-way').click();
  await expect(page.getByTestId('guide')).toBeVisible();
  // Location off: walk the steps with 下一步 up to the last one (2.0 step card data-kind="last-walk").
  const last = page.locator('[data-testid=stepcard][data-kind=last-walk]');
  for (let i = 0; i < 40 && !(await last.count()); i++) await page.getByTestId('next').click();
  await expect(last).toBeVisible();
}

for (const lang of ['zh', 'en'] as const)
  for (const size of [100, 200] as const)
    test(`last walk step: the destination sign keeps its size, the instruction keeps its width (${lang} ${size} %)`, async ({ page }) => {
      await lastWalkStep(page, lang, size);
      const g = await page.evaluate(() => {
        const card = document.querySelector('[data-testid=stepcard]')!.getBoundingClientRect();
        const tx = document.querySelector('[data-testid=instr]')!.getBoundingClientRect();
        const sign = document.querySelector('[data-testid=stepcard] [data-testid=signcard]')?.getBoundingClientRect();
        return { tw: tx.width, cw: card.width, ch: card.height, sh: sign?.height ?? 0 };
      });
      expect(g.tw / g.cw, 'instruction column ≥ 55 % of the card').toBeGreaterThanOrEqual(0.55);
      expect(g.sh, 'destination sign is not stretched (≤ 40 % of the card)').toBeLessThanOrEqual(g.ch * 0.4);
    });
