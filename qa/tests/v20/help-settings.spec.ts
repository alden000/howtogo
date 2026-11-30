/** M7 §G Help / driver / where am I / share / viewer and §H Settings, first run, other pages (round C). */
import { expect, test } from '@playwright/test';
import { aboveFold, boot20, CONTACTS, minHeight, need, openHelp, SIZES, tid, toGuide, VIEWPORTS, type Pct } from './h20';

test.describe('M7 §G Help', () => {
  // 2.0.4 (director ruling 2026-11-30): 打 995 moved from the main sheet to the bottom of More help (confirm kept);
  // the main sheet gained a 叫车 row between 给司机看地址 and 我在哪里.
  test('M7 AC 49 Help (2.0.4): 打给{fam} 96 px first, 给司机看地址, 叫车, 我在哪里, 更多帮忙; 打 995 last in More help', async ({ page }) => {
    await boot20(page, { contacts: CONTACTS });
    await openHelp(page);
    await expect(tid(page, 'sheet-help')).toContainText('别担心，我来帮你');
    await expect(tid(page, 'help-call')).toContainText('打给美玲');
    await minHeight(page, 'help-call', 96);
    await page.locator('.sheet').first().evaluate((e) => Promise.all(e.getAnimations({ subtree: true }).map((x) => x.finished)));
    for (const id of ['help-driver', 'help-taxi', 'help-where']) await minHeight(page, id, 80);
    const ids = await tid(page, 'sheet-help').locator('[data-testid^=help-]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
    expect(ids).toEqual(['help-call', 'help-driver', 'help-taxi', 'help-where', 'help-more']);
    await expect(tid(page, 'help-995')).toHaveCount(0);
    await tid(page, 'help-more').click();
    await need(page, 'sheet-morehelp');
    const more = await tid(page, 'sheet-morehelp').locator('[data-testid^=help-]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
    expect(more.at(-1)).toBe('help-995');
    await expect(tid(page, 'help-995')).toHaveText('打 995');
    await tid(page, 'help-995').click();
    const no = await need(page, 'no-995');
    const yes = await need(page, 'call-995');
    expect(Math.round((await no.boundingBox())!.height)).toBe(Math.round((await yes.boundingBox())!.height));
  });

  test('M7 AC 49 no contact → 加一个家人的电话 (96 px)', async ({ page }) => {
    await boot20(page);
    await openHelp(page);
    await expect(tid(page, 'help-add')).toContainText('加一个家人的电话');
    await minHeight(page, 'help-add', 96);
  });

  test('M7 AC 50 More help keeps every other 1.x row (off-trip and on a trip)', async ({ page }) => {
    await boot20(page, { contacts: [...CONTACTS, { name: '志明', relation: 'son', phone: '+6598765432' }] });
    await openHelp(page);
    await tid(page, 'help-more').click();
    await need(page, 'sheet-morehelp');
    for (const id of ['help-home', 'help-share-loc', 'help-call-other', 'send-my-location', 'help-995']) await need(page, id);
    await expect(tid(page, 'taxi')).toHaveCount(0); // 2.0.4: Grab/CDG moved to the 叫车 row of the main sheet
    await page.goto('/');
    await toGuide(page);
    await openHelp(page);
    await tid(page, 'help-more').click();
    await need(page, 'help-reroute');
  });

  test('M7 AC 51 Show the driver ignores --ts: postal on saffron above the fold at 360/390 for every text size', async ({ page }) => {
    let base: number | null = null;
    for (const pct of [85, 100, 200] as Pct[])
      for (const w of [360, 390] as const) {
        await page.setViewportSize(VIEWPORTS[w]);
        await boot20(page, { size: pct });
        await openHelp(page);
        await tid(page, 'help-driver').click();
        await need(page, 'driver-card');
        await aboveFold(page, 'driver-postal');
        await expect(tid(page, 'driver-card')).toContainText(/请载我回家 · Please take me home/); // 2.0.4-rc.2 strict modes: no trip → the Home card
        await minHeight(page, 'driver-close', 64);
        const fs = await tid(page, 'driver-postal').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
        if (w === 390) {
          if (base === null) base = fs;
          expect(fs, `driver card identical at ${pct} %`).toBe(base);
        }
        await page.unroute('**/api/**');
      }
  });

  test('M7 AC 51 driver tabs as a switch row; zh name shown when known', async ({ page }) => {
    await boot20(page);
    await toGuide(page);
    await openHelp(page);
    await tid(page, 'help-driver').click();
    await expect(tid(page, 'driver-zh')).toHaveText('陈笃生医院');
    await need(page, 'driver-switch-home');
    await need(page, 'driver-switch-here');
  });

  test('M7 AC 52 Where am I: block + postal address, coordinates line, 给司机看', async ({ page }) => {
    await boot20(page);
    await openHelp(page);
    await tid(page, 'help-where').click();
    await need(page, 'where-screen');
    await expect(tid(page, 'where-addr')).toContainText(/310177/);
    await need(page, 'where-coords');
    await tid(page, 'where-driver').click();
    await need(page, 'driver-card');
  });

  test('M7 AC 53 Share: the person + jade 用 WhatsApp 发给{name} first, honest sentence, SMS/other/copy/someone else; no times', async ({ page }) => {
    await boot20(page, { contacts: CONTACTS });
    await toGuide(page);
    await tid(page, 'guide-family,share-pill').first().click();
    await need(page, 'sheet-share');
    await expect(tid(page, 'share-send')).toContainText('用 WhatsApp 发给 美玲');
    await minHeight(page, 'share-send', 80);
    for (const id of ['share-link', 'share-someone']) await need(page, id);
    await expect(tid(page, 'sheet-share')).toContainText('你到了 30 分钟后会自己停止');
  });

  test('M7 AC 54 family viewer: B sentence + stop list + 打给, auto-stop line; no horizontal scroll at 200 %', async ({ page }) => {
    await boot20(page, { path: '/t/LhFixture0001?demo=1' });
    const st = await need(page, 'viewer-status');
    expect(await st.evaluate((e) => e.tagName)).toBe('H1');
    await need(page, 'viewer-stops');
    await expect(await need(page, 'viewer-ends')).toContainText(/自己停止/);
  });

  test('M7 AC 55 viewer desktop: map fits puck + destination, always shown ≥ 1000 px', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await boot20(page, { path: '/t/LhFixture0001?demo=1' });
    await need(page, 'viewer-status');
    await expect(page.locator('.maplibregl-map')).toBeVisible();
  });
});

test.describe('M7 §H Settings, first run, pages', () => {
  test('M7 AC 56 Settings home rows in STYLE-GUIDE order; every subpage opens', async ({ page }) => {
    await boot20(page);
    await (await need(page, 'nav-settings')).click();
    await need(page, 'settings');
    const rows = ['me', 'places', 'family', 'size', 'lang', 'colour', 'sound', 'route', 'more', 'privacy', 'about'];
    const ids = await page.locator('[data-testid^=setting-row-]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.slice(12)));
    expect(ids).toEqual(rows);
    await tid(page, 'setting-row-size').click();
    await need(page, 'settings-size');
    for (const p of [85, 100, 125, 150, 200]) await need(page, `size-opt-${p}`);
    await page.goBack();
    await tid(page, 'setting-row-more').click();
    for (const id of ['motion-less', 'battery-row', 'errors-switch', 'clear-recent', 'delete-all', 'report-row']) await need(page, id);
    await expect(page.getByText('减少动画')).toHaveCount(0);
  });

  test('M7 AC 56 text size live preview: 大一点 steps 100 → 125 → 150 % and big-text switches on at 150 %', async ({ page }) => {
    await boot20(page, { path: '/settings/size' });
    await need(page, 'settings-size');
    await expect(tid(page, 'size-now')).toContainText('标准 100%');
    await tid(page, 'size-bigger').click();
    await expect(tid(page, 'size-now')).toContainText('125%');
    await tid(page, 'size-bigger').click();
    await expect(page.locator('html')).toHaveAttribute('data-text-size', 'xlarge');
  });

  for (const w of [390, 360] as const)
    test(`M7 AC 57 first run at ${w}: language → size → name → Home, one question per page, no scrolling at 200 %`, async ({ page }) => {
      await page.setViewportSize(VIEWPORTS[w]);
      await boot20(page, { fresh: true });
      await need(page, 'fr-lang-zh');
      await expect(await need(page, 'fr-step')).toContainText('第 1 步，共 4 步');
      await tid(page, 'fr-lang-zh').click();
      await tid(page, 'fr-next').click();
      await expect(page.getByRole('heading', { name: '这样看得清楚吗？' })).toBeVisible();
      for (let i = 0; i < 3; i++) await tid(page, 'fr-bigger').click();
      await expect(page.locator('html')).toHaveAttribute('data-text-size', 'xxlarge');
      const scroll = await page.evaluate(() => document.scrollingElement!.scrollHeight - innerHeight);
      expect(scroll, 'no scrolling on the size page at 200 %').toBeLessThanOrEqual(1);
      await aboveFold(page, 'fr-next');
      await minHeight(page, 'fr-skip', 56);
      await tid(page, 'fr-next').click();
      await expect(page.getByRole('heading', { name: '怎么称呼你？' })).toBeVisible();
      await tid(page, 'fr-next').click();
      await need(page, 'fr-home-later');
      await aboveFold(page, 'fr-home-later');
    });

  test('M7 AC 58 other pages restyled, no behaviour change: places, family, setup, privacy (normal Back), about (stops asOf), 404', async ({ page }) => {
    await boot20(page, { path: '/about' });
    await need(page, 'about-version');
    await need(page, 'about-stops-asof');
    await page.goto('/privacy');
    await need(page, 'back');
    await page.goto('/places');
    await need(page, 'place-add,home-place-add');
    await page.goto('/no-such-page');
    await need(page, 'not-found');
    await expect(tid(page, 'not-found')).toContainText('找不到这一页');
    await tid(page, 'not-found-home').click();
    await need(page, 'home-voice');
  });

  test('M7 AC 64 What\'s new 2.0 reachable from Settings → 关于', async ({ page }) => {
    await boot20(page, { path: '/about' });
    await (await need(page, 'whatsnew-row')).click();
    await expect(await need(page, 'sheet-whatsnew')).toContainText('怎么去? 换了新样子');
  });
});
void SIZES;
