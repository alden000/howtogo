/**
 * 2.0 foundation: the components gallery (gallery.html, dev/e2e only; docs/process/2.0-ui-contract.md).
 * Baselines `v2-gallery-{group}-{light|dark}-{100|200}-zh.png` at 390×844, DPR 1 (STYLE-GUIDE v2.0 §7 naming).
 * Plus scans on the shared components: no horizontal scroll at 320 px, targets ≥ 56 px (hero 80, call 96) at 85/100/200 %,
 * missing data draws nothing, Lexend is the Latin face.
 * Re-record (Developer only): qa/scripts/dev-e2e-docker.sh e2e/gallery-20.spec.ts --update-snapshots
 */
import { expect, test, type Page } from '@playwright/test';

const GROUPS = ['buttons', 'plates', 'signs', 'step', 'route', 'help'] as const;
const TS = { 85: 'small', 100: 'normal', 200: 'xxlarge' } as const;

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });

async function open(page: Page, q: { g?: string; theme?: 'light' | 'dark'; size?: 85 | 100 | 200; lang?: 'zh' | 'en' }) {
  const p = new URLSearchParams({ theme: q.theme ?? 'light', ts: TS[q.size ?? 100], lang: q.lang ?? 'zh' });
  if (q.g) p.set('g', q.g);
  await page.goto(`/gallery.html?${p}`);
  await expect(page.locator('.gal')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

for (const theme of ['light', 'dark'] as const)
  for (const size of [100, 200] as const)
    for (const g of GROUPS)
      test(`v2 gallery ${g} ${theme} ${size} zh`, async ({ page }) => {
        await open(page, { g, theme, size });
        await expect(page).toHaveScreenshot(`v2-gallery-${g}-${theme}-${size}-zh.png`, { fullPage: true });
      });

test('v2 gallery: Lexend is loaded from our origin; no third-party request', async ({ page }) => {
  const foreign: string[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith('http://localhost') && !r.url().startsWith('data:')) foreign.push(r.url());
  });
  await open(page, {});
  expect(await page.evaluate(() => document.fonts.check('600 22px "Lexend"', 'Toa Payoh'))).toBe(true);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('22px');
  expect(foreign).toEqual([]);
});

test('v2 gallery: missing data draws nothing (no exit card, no compass)', async ({ page }) => {
  await open(page, {});
  await expect(page.getByTestId('gal-missing').getByTestId('signcard')).toHaveCount(0);
  await expect(page.getByTestId('gal-nocompass').getByTestId('compass')).toHaveCount(0);
  await expect(page.getByTestId('gal-signs').getByTestId('signcard')).toHaveCount(6);
  // pole: her bus lit + 5 others + "+3 辆"
  await expect(page.getByTestId('gal-signs').locator('.signcard.pole').first().locator('.svc span')).toHaveText(['139', '8', '26', '31', '73', '145', '+3 辆']);
});

for (const size of [85, 100, 200] as const)
  for (const width of [320, 390] as const)
    test(`v2 gallery scans @${width} ${size}%: no horizontal scroll, targets ≥ 56 (hero 80, call 96)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await open(page, { size });
      const r = await page.evaluate(() => {
        const out: string[] = [];
        if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`page scrollWidth ${document.documentElement.scrollWidth} > ${innerWidth}`);
        for (const el of document.querySelectorAll<HTMLElement>('.gal *')) if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === 'visible' && el.clientWidth > 0 && !el.closest('.sr')) {
          // only report text clipping on leaf-ish boxes
          if (el.children.length === 0) out.push(`overflow ${el.className || el.tagName}: ${el.textContent?.slice(0, 20)}`);
        }
        const min = (sel: string, px: number) => {
          for (const el of document.querySelectorAll<HTMLElement>(sel)) {
            const b = el.getBoundingClientRect();
            if (b.height < px - 0.5 || b.width < 56 - 0.5) out.push(`${sel} ${Math.round(b.width)}×${Math.round(b.height)} < ${px}: ${el.textContent?.trim().slice(0, 16)}`);
          }
        };
        min('.gal button, .gal .bt', 56);
        min('.gal .bt.hero, .gal .hb.plain', 80);
        min('.gal .hb.call', 96);
        return out;
      });
      expect(r).toEqual([]);
    });
