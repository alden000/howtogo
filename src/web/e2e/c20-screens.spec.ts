/**
 * 2.0 round C screens (STYLE-GUIDE v2.0 H9, H9m, 995, H10, H10w, S + subpages, L1, L2, X1): behaviour + baselines.
 * Baselines `v2-{frame}-{state}-{light|dark}-{85|100|200}-{zh|en}.png` at 390×844 DPR 1 (as the gallery), ★ frames
 * also `-360-200`. Every screen is opened from round C's own pages (/settings, /where), so the baselines do not depend
 * on Home (round A). Fixture data only (fictional names and numbers).
 * Re-record (Developer only): qa/scripts/dev-e2e-docker.sh e2e/c20-screens.spec.ts --update-snapshots
 */
import { expect, test, type Page } from '@playwright/test';
import { hermetic, onboarded } from './util';

test.use({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });

const SIZE = { 85: 'small', 100: 'standard', 150: 'xlarge', 200: 'xxlarge' } as const;
type Pct = keyof typeof SIZE;
const HOME = { name: 'Blk 79 Toa Payoh Lor 4', address: '79 Lorong 4 Toa Payoh Singapore 310079', postal: '310079', lat: 1.3355, lng: 103.8505 };
const NOPOSTAL = { name: 'Admiralty Grove', lat: 1.4406, lng: 103.8009 };
const CONTACTS = [{ name: '美玲', relation: 'daughter', phone: '+6591234567', lang: 'zh' }];

interface Open {
  size?: Pct;
  theme?: 'light' | 'dark';
  lang?: 'zh' | 'en';
  contacts?: unknown[];
  home?: unknown;
  recents?: unknown[];
}
async function boot(page: Page, path: string, o: Open = {}) {
  await hermetic(page);
  await page.clock.setFixedTime(new Date('2026-11-18T10:15:00+08:00'));
  if (o.theme) await page.emulateMedia({ colorScheme: o.theme });
  await page.route('**/api/**', (r) => {
    const p = new URL(r.request().url()).pathname;
    if (p === '/api/revgeocode') return r.fulfill({ json: { name: 'Toa Payoh Central', address: 'Toa Payoh Central Singapore 310177', postal: '310177', block: '177' } });
    if (p === '/api/health') return r.fulfill({ json: { ok: true } });
    return r.fulfill({ status: 404, json: { error: { code: 'not_found' } } });
  });
  await onboarded(page, { lang: o.lang ?? 'zh', textSize: SIZE[o.size ?? 100], theme: o.theme ?? 'auto', name: '林阿姨' });
  await page.addInitScript((x) => {
    localStorage.setItem('howtogo.places', JSON.stringify({ home: x.home === null ? undefined : (x.home ?? null), others: [] }));
    if (x.contacts) localStorage.setItem('howtogo.family.v1', JSON.stringify(x.contacts));
    if (x.recents) localStorage.setItem('howtogo.recents.v2', JSON.stringify(x.recents));
  }, { home: o.home === undefined ? HOME : o.home, contacts: o.contacts ?? null, recents: o.recents ?? null } as Record<string, unknown>);
  await page.goto(path);
  await page.evaluate(() => document.fonts.ready);
}
const tid = (page: Page, id: string) => page.locator(`[data-testid="${id}"]`);
const shot = (page: Page, name: string) => expect(page).toHaveScreenshot(`${name}.png`, { animations: 'disabled' });
const openHelp = async (page: Page) => {
  await tid(page, 'bar-help').first().click();
  await expect(tid(page, 'sheet-help')).toBeVisible();
};
const noHScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
const h = (page: Page, id: string) => tid(page, id).first().evaluate((e) => e.getBoundingClientRect().height);

test.describe('H9 Help', () => {
  test('big buttons, call 96 first, 叫车 row; More help keeps the 1.x rows and 995 (last); 995 confirm equal buttons', async ({ page }) => {
    await boot(page, '/settings', { contacts: [...CONTACTS, { name: '志明', relation: 'son', phone: '+6598765432' }] });
    await openHelp(page);
    await expect(tid(page, 'sheet-help')).toContainText('别担心，我来帮你');
    await expect(tid(page, 'help-call')).toHaveText('打给美玲');
    await expect(tid(page, 'help-call')).toHaveAttribute('aria-label', '打给美玲，女儿，一按就打');
    expect(await h(page, 'help-call')).toBeGreaterThanOrEqual(95.5); // sub-pixel: the sheet slides to a fractional y
    for (const id of ['help-driver', 'help-taxi', 'help-where']) expect(await h(page, id)).toBeGreaterThanOrEqual(79.5); // sub-pixel, as above
    const ids = await tid(page, 'sheet-help').locator('[data-testid^=help-]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
    expect(ids).toEqual(['help-call', 'help-driver', 'help-taxi', 'help-where', 'help-more']);
    // 2.0.4: 叫车 opens Show the driver + Grab + CDG Zig inline (no navigation); no trip → the home card.
    await expect(tid(page, 'htaxi-grab')).toHaveCount(0);
    await tid(page, 'help-taxi').click();
    await expect(tid(page, 'help-taxi')).toHaveAttribute('aria-expanded', 'true');
    for (const id of ['htaxi-driver', 'htaxi-grab', 'htaxi-cdg']) await expect(tid(page, id)).toBeVisible();
    await tid(page, 'help-taxi').click();
    await expect(tid(page, 'htaxi-grab')).toHaveCount(0);
    await tid(page, 'help-more').click();
    await expect(tid(page, 'sheet-morehelp')).toBeVisible();
    for (const id of ['help-home', 'help-share-loc', 'help-call-other', 'send-my-location', 'help-995']) await expect(tid(page, id)).toBeVisible();
    await expect(tid(page, 'taxi')).toHaveCount(0);
    const more = await tid(page, 'sheet-morehelp').locator('[data-testid^=help-],[data-testid=send-my-location]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
    expect(more.at(-1)).toBe('help-995');
    await tid(page, 'help-995').click();
    const [a, b] = [await h(page, 'call-995'), await h(page, 'no-995')];
    expect(Math.abs(a - b)).toBeLessThan(0.5);
    expect(a).toBeGreaterThanOrEqual(79.5); // sub-pixel: the 995 sheet slides in over More help
    await page.goBack();
    await expect(tid(page, 'sheet-morehelp')).toBeVisible();
  });

  for (const theme of ['light', 'dark'] as const)
    for (const size of [100, 200] as const)
      test(`v2-H9-home-${theme}-${size}-zh`, async ({ page }) => {
        await boot(page, '/settings', { theme, size, contacts: CONTACTS });
        await openHelp(page);
        await shot(page, `v2-H9-home-${theme}-${size}-zh`);
      });
  test('v2-H9-home-light-200-zh-360 (all rows fit without scrolling inside the sheet)', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await boot(page, '/settings', { size: 200, contacts: CONTACTS });
    await openHelp(page);
    // Measure once the sheet has finished sliding in (it opens at its top since the integration round).
    await page.locator('.sheet').evaluate((e) => Promise.all(e.getAnimations({ subtree: true }).map((x) => x.finished)));
    const b = await tid(page, 'help-more').boundingBox();
    expect(b!.y + b!.height).toBeLessThanOrEqual(740);
    await shot(page, 'v2-H9-home-light-360-200-zh');
  });
  test('v2-H9-nocontacts / H9m / 995 / en', async ({ page }) => {
    await boot(page, '/settings');
    await openHelp(page);
    expect(await h(page, 'help-add')).toBeGreaterThanOrEqual(96);
    await shot(page, 'v2-H9-nocontacts-light-100-zh');
    await tid(page, 'help-more').click();
    await shot(page, 'v2-H9m-home-light-100-zh');
    await tid(page, 'help-995').click();
    await shot(page, 'v2-H9-995-light-100-zh');
  });
  test('v2-H9-home-light-100-en', async ({ page }) => {
    await boot(page, '/settings', { lang: 'en', contacts: CONTACTS });
    await openHelp(page);
    await expect(tid(page, 'help-call')).toHaveText('Call 美玲');
    await shot(page, 'v2-H9-home-light-100-en');
  });
});

test.describe('H10 Show the driver', () => {
  test('card ignores the text size: identical postal size at 85/100/200; postal above the fold; switch row; Back closes', async ({ page }) => {
    let base: number | null = null;
    for (const size of [85, 100, 200] as const)
      for (const w of [360, 390] as const) {
        await page.setViewportSize({ width: w, height: w === 360 ? 740 : 844 });
        await page.goto('about:blank');
        await boot(page, '/settings', { size });
        await openHelp(page);
        await tid(page, 'help-driver').click();
        // 2.0.4-rc.2: no trip → Home mode, 请载我回家 (never 请载我到 + Home).
        await expect(tid(page, 'driver-lead')).toHaveText('请载我回家 · Please take me home');
        await expect(tid(page, 'driver-postal')).toHaveText('310079');
        const r = await tid(page, 'driver-postal').boundingBox();
        expect(r!.y + r!.height).toBeLessThanOrEqual(w === 360 ? 740 : 844);
        expect(await h(page, 'driver-close')).toBeGreaterThanOrEqual(64);
        const fs = await tid(page, 'driver-postal').locator('span').evaluate((e) => getComputedStyle(e).fontSize);
        if (w === 390) expect(fs).toBe((base ??= Number.parseFloat(fs)) + 'px');
        await expect(tid(page, 'driver-switch-here')).toBeVisible();
        await expect(tid(page, 'driver-switch-dest')).toHaveCount(0);
        await noHScroll(page);
        await page.unroute('**/api/**');
      }
    await page.goBack();
    await expect(tid(page, 'driver-card')).toHaveCount(0);
    await expect(tid(page, 'sheet-help')).toBeVisible();
  });
  test('1.2 back-fill: a Home without a postal code gets the full address and keeps it', async ({ page }) => {
    await boot(page, '/settings', { home: NOPOSTAL });
    await openHelp(page);
    await tid(page, 'help-driver').click();
    await expect(tid(page, 'driver-postal')).toHaveText('310177');
    await expect(tid(page, 'driver-addr')).toContainText('Toa Payoh Central, Singapore');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('howtogo.places')!).home.postal)).toBe('310177');
  });
  test('no Home: 还没设好家的地址 + 设好你的家; here card from the switch row', async ({ page }) => {
    await boot(page, '/settings', { home: null });
    await openHelp(page);
    await tid(page, 'help-driver').click();
    await expect(tid(page, 'driver-nohome')).toContainText('还没设好家的地址');
    await shot(page, 'v2-H10-nohome-light-100-zh');
    await tid(page, 'driver-switch-here').click();
    await expect(tid(page, 'driver-card')).toContainText('我在这里 · I am here');
    await expect(tid(page, 'driver-postal')).toHaveText('310177');
  });
  for (const theme of ['light', 'dark'] as const)
    for (const size of [100, 200] as const)
      test(`v2-H10-home-${theme}-${size}-zh`, async ({ page }) => {
        await boot(page, '/settings', { theme, size });
        await openHelp(page);
        await tid(page, 'help-driver').click();
        await expect(tid(page, 'driver-postal')).toBeVisible();
        await shot(page, `v2-H10-home-${theme}-${size}-zh`);
      });
  test('v2-H10-home-light-360-200-zh + here', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await boot(page, '/settings', { size: 200 });
    await openHelp(page);
    await tid(page, 'help-driver').click();
    await expect(tid(page, 'driver-postal')).toBeVisible();
    await shot(page, 'v2-H10-home-light-360-200-zh');
    await tid(page, 'driver-switch-here').click();
    await expect(tid(page, 'driver-postal')).toHaveText('310177');
    await shot(page, 'v2-H10-here-light-360-200-zh');
  });
});

test.describe('H10w Where am I', () => {
  test('address plate with postal, coordinates, 给司机看 → here card', async ({ page }) => {
    await boot(page, '/where', { contacts: CONTACTS });
    await expect(tid(page, 'where-addr')).toContainText('310177');
    await expect(tid(page, 'where-coords')).toContainText(/1\.334[67], 103\.849[01]/);
    await expect(tid(page, 'where-send')).toContainText('把我的位置发给美玲');
    await shot(page, 'v2-H10w-here-light-100-zh');
    await tid(page, 'where-driver').click();
    await expect(tid(page, 'driver-card')).toContainText('我在这里 · I am here');
  });
  test('v2-H10w-here-light-200-zh', async ({ page }) => {
    await boot(page, '/where', { size: 200, contacts: CONTACTS });
    await expect(tid(page, 'where-addr')).toContainText('310177');
    await noHScroll(page);
    await shot(page, 'v2-H10w-here-light-200-zh');
  });
});

test.describe('S Settings', () => {
  test('home rows in order, each subpage opens with its testids; Back → S', async ({ page }) => {
    await boot(page, '/settings', { contacts: CONTACTS });
    await expect(tid(page, 'setting-row-about')).toBeVisible();
    const ids = await page.locator('[data-testid^=setting-row-]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.slice(12)));
    expect(ids).toEqual(['me', 'places', 'family', 'size', 'lang', 'colour', 'sound', 'route', 'more', 'privacy', 'about']);
    await expect(tid(page, 'setting-row-size')).toHaveAttribute('aria-label', '字的大小，现在是标准 100%');
    const pages: [string, string[]][] = [
      ['me', ['row-name', 'row-home']],
      ['family', ['contacts', 'contact-add', 'family-setup', 'my-phone']],
      ['size', ['size-bigger', 'size-smaller', 'size-now', 'size-opt-85', 'size-opt-200']],
      ['lang', ['lang-zh', 'lang-en']],
      ['colour', ['theme-auto', 'theme-light', 'theme-dark']],
      ['sound', ['voice-switch', 'test-voice', 'haptics-switch']],
      ['route', ['pref-least_walk', 'pref-fewest_transfers', 'pref-fastest', 'wheelchair-switch', 'concession-switch', 'lift-switch']],
      ['more', ['motion-auto', 'motion-less', 'motion-normal', 'battery-row', 'clear-recent', 'errors-switch', 'delete-all', 'report-row']],
    ];
    for (const [row, need] of pages) {
      await tid(page, `setting-row-${row}`).click();
      for (const id of need) await expect(tid(page, id).first(), `${row}: ${id}`).toBeVisible();
      await tid(page, 'back').first().click();
      await expect(tid(page, 'settings')).toBeVisible();
    }
    await expect(page.getByText('减少动画')).toHaveCount(0);
  });
  test('S-size: 大一点 100 → 125 → 150 % (big-text on), 小一点 down to 85 % with the caption', async ({ page }) => {
    await boot(page, '/settings/size');
    await expect(tid(page, 'size-now')).toHaveText('现在：标准 100%');
    await tid(page, 'size-bigger').click();
    await expect(tid(page, 'size-now')).toContainText('125%');
    await tid(page, 'size-bigger').click();
    await expect(page.locator('html')).toHaveAttribute('data-text-size', 'xlarge');
    await tid(page, 'size-opt-85').click();
    await expect(tid(page, 'size-85-note')).toBeVisible();
    await expect(tid(page, 'size-smaller')).toHaveAttribute('aria-disabled', 'true');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('howtogo.settings')!).textSize)).toBe('small');
  });
  test('S-more: clear recents says saved places stay (QA-78); nothing to clear → disabled row', async ({ page }) => {
    await boot(page, '/settings/more', { recents: [{ to: HOME, date: '2026-11-17' }] });
    await tid(page, 'clear-recent').click();
    await expect(tid(page, 'clear-body')).toHaveText(/^常去的地方不会删除/);
    await shot(page, 'v2-S-clear-light-100-zh');
    await tid(page, 'clear-yes').click();
    await expect(tid(page, 'clear-recent')).toContainText('没有记录');
  });
  test('S-route and S-sound change at once', async ({ page }) => {
    await boot(page, '/settings/route');
    await tid(page, 'pref-fastest').click();
    await expect(tid(page, 'pref-fastest')).toHaveAttribute('aria-checked', 'true');
    await tid(page, 'wheelchair-switch').click();
    await expect(tid(page, 'wheelchair-switch')).toHaveAttribute('aria-checked', 'true');
    await page.goto('/settings/sound');
    await tid(page, 'voice-switch').click();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('howtogo.settings')!).muted)).toBe(true);
  });
  test('CLS on Settings < 0.05 (everything in the first paint)', async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { __cls: number }).__cls = 0;
      new PerformanceObserver((l) => {
        for (const e of l.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value;
      }).observe({ type: 'layout-shift', buffered: true });
    });
    await boot(page, '/settings');
    await expect(tid(page, 'setting-row-about')).toBeVisible();
    await page.waitForTimeout(1200);
    expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls)).toBeLessThan(0.05);
  });
  test('Settings home height is stable across loads (the 1.x full-page 3458/3479 px flake)', async ({ page }) => {
    const heights: number[] = [];
    for (let i = 0; i < 3; i++) {
      await page.goto('about:blank');
      await boot(page, '/settings');
      await expect(tid(page, 'setting-row-about')).toBeVisible();
      heights.push(await tid(page, 'settings').evaluate((e) => e.scrollHeight));
      await page.unroute('**/api/**');
    }
    expect(new Set(heights).size).toBe(1);
  });

  for (const theme of ['light', 'dark'] as const)
    for (const size of [100, 200] as const)
      test(`v2-S-home-${theme}-${size}-zh`, async ({ page }) => {
        await boot(page, '/settings', { theme, size, contacts: CONTACTS });
        await expect(tid(page, 'setting-row-about')).toBeVisible();
        await shot(page, `v2-S-home-${theme}-${size}-zh`);
      });
  test('v2-S-home-light-360-200-zh: rows 1–4 above the fold', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await boot(page, '/settings', { size: 200, contacts: CONTACTS });
    const b = await tid(page, 'setting-row-size').boundingBox();
    expect(b!.y + b!.height).toBeLessThanOrEqual(740);
    await noHScroll(page);
    await shot(page, 'v2-S-home-light-360-200-zh');
  });
  test('v2-S-home-light-100-en', async ({ page }) => {
    await boot(page, '/settings', { lang: 'en', contacts: CONTACTS });
    await expect(tid(page, 'setting-row-size')).toContainText('Text size');
    await shot(page, 'v2-S-home-light-100-en');
  });
  for (const size of [85, 100, 200] as const)
    test(`v2-S-size-light-${size}-zh`, async ({ page }) => {
      await boot(page, '/settings/size', { size });
      await noHScroll(page);
      await shot(page, `v2-S-size-light-${size}-zh`);
    });
  test('v2-S-size-light-360-200-zh', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await boot(page, '/settings/size', { size: 200 });
    await noHScroll(page);
    await shot(page, 'v2-S-size-light-360-200-zh');
  });
  for (const sub of ['me', 'lang', 'colour', 'sound', 'route', 'more', 'family'] as const)
    test(`v2-S-${sub}-light-100-zh`, async ({ page }) => {
      await boot(page, `/settings/${sub}`, { contacts: CONTACTS });
      await expect(page.locator(`[data-testid="${sub === 'family' ? 'contacts' : `settings-${sub}`}"]`)).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await shot(page, `v2-S-${sub}-light-100-zh`);
    });
});

test.describe('Pages', () => {
  test('L2 About: version, stops data date, What\'s new 2.0 row opens the 2.0 sheet', async ({ page }) => {
    await boot(page, '/about');
    await expect(tid(page, 'about-version')).toBeVisible();
    await expect(tid(page, 'about-stops-asof')).toBeVisible();
    // 2.0.3: the real line is "版本 <APP_VERSION>（<build day>）"; both change every release / day, so the baseline
    // pins it to a fixed text of the release length (no re-record on a version bump or a new build day).
    await expect(tid(page, 'about-version')).toHaveText(/^版本 \d+\.\d+\.\d+(-rc\.\d+)?（\d{4}年\d{1,2}月\d{1,2}日）$/);
    await tid(page, 'about-version').evaluate((e) => (e.textContent = '版本 2.0.0（2026年11月18日）'));
    await shot(page, 'v2-L2-live-light-100-zh');
    await tid(page, 'whatsnew-row').click();
    await expect(tid(page, 'sheet-whatsnew')).toContainText('怎么去? 换了新样子');
    // QA-86: L2 name (over About); a20 owns v2-L3-whatsnew2-light-100-zh (over Home). Same file name made one always fail.
    await shot(page, 'v2-L2-whatsnew2-light-100-zh');
  });
  test('X1 not found → 回到首页', async ({ page }) => {
    await boot(page, '/no-such-page');
    await expect(tid(page, 'not-found')).toContainText('找不到这一页');
    await shot(page, 'v2-X1-light-100-zh');
    await tid(page, 'not-found-home').click();
    await expect(page).toHaveURL(/\/$/);
  });
  test('L1 Privacy: opened on its own → Back (with history) or 打开 怎么去?; from the app → Back', async ({ page }) => {
    await boot(page, '/privacy');
    await expect(page.locator('[data-testid="pv-open"],[data-testid="back"]').first()).toBeVisible();
    await shot(page, 'v2-L1-top-light-100-zh');
    await page.goto('/settings');
    await tid(page, 'setting-row-privacy').click();
    await expect(tid(page, 'privacy-page')).toBeVisible();
    await tid(page, 'back').click();
    await expect(tid(page, 'settings')).toBeVisible();
  });
});
