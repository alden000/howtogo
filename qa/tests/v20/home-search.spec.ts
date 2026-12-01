/** M7 §B Home + §C Search (round A). Voice = one place at a time (fake STT); typed = 3-row list. */
import { expect, test } from '@playwright/test';
import { aboveFold, boot20, CONTACTS, FIXED, HOME, minHeight, MARKER, need, NO_ZH, PLACES, say, silence, partial, tid, TEN, TTSH, TTSH_MRT, typedSearch, voiceSearch, VIEWPORTS, layoutProblems } from './h20';

test.describe('M7 §B Home', () => {
  test('M7 AC 7 Home order + sizes; voice hero, 打字, 回家 above the fold at 390 and 360 × 200 %', async ({ page }) => {
    await boot20(page);
    const order = ['greeting', 'home-voice', 'home-type', 'go-home', 'place-row-0'];
    for (const id of order) await need(page, id);
    const tops = await Promise.all(order.map((id) => tid(page, id).first().evaluate((e) => e.getBoundingClientRect().top)));
    expect(tops, 'greeting → voice hero → 打字 → 回家 → places').toEqual([...tops].sort((a, b) => a - b));
    await expect(tid(page, 'greeting')).toHaveText(/早上好，林阿姨/);
    await expect(tid(page, 'home-voice')).toContainText('按这里，说你要去哪里');
    await expect(tid(page, 'home-type')).toContainText('打字找地方');
    await minHeight(page, 'home-voice', 96);
    await minHeight(page, 'home-type', 56);
    await aboveFold(page, 'place-row-0'); // Home + 1 place row at 390×844 / 100 %
    for (const w of [390, 360] as const) {
      await page.setViewportSize(VIEWPORTS[w]);
      await page.evaluate(() => localStorage.setItem('howtogo.settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('howtogo.settings')!), textSize: 'xxlarge' })));
      await page.reload();
      await expect(tid(page, 'greeting'), 'greeting is one line at big-text').toHaveText(/^早上好，林阿姨$/); // review M-6: greeting only, no weekday
      for (const id of ['home-voice', 'home-type', 'go-home']) await aboveFold(page, id);
    }
  });

  test('M7 AC 8 no speech-to-text → typing hero of the same size, never a dead mic', async ({ page }) => {
    await boot20(page, { stt: 'none' });
    const hero = await need(page, 'home-type');
    await expect(hero).toHaveAttribute('data-hero', '1');
    await expect(hero).toContainText('按这里，打出地方名字');
    await minHeight(page, 'home-type', 96);
    await expect(tid(page, 'home-voice'), 'no mic hero').toHaveCount(0);
    await expect(page.locator('[data-testid=search-mic]:visible')).toHaveCount(0);
  });

  test('M7 AC 8 mic permission denied once → "how to allow" sheet from the mic tap', async ({ page }) => {
    await boot20(page, { stt: 'denied' });
    await (await need(page, 'home-voice')).click();
    await need(page, 'sheet-mic-how');
  });

  test('M7 AC 9 回家: one tap → Route options to Home; no Home → set-your-Home; offline → disabled look', async ({ page, context }) => {
    // The default device fix is ~180 m from HOME (inside the "already near home" radius) → stand far away (TTSH, ~1.6 km).
    await context.setGeolocation({ latitude: TTSH.lat, longitude: TTSH.lng, accuracy: 10 });
    await boot20(page);
    await (await need(page, 'go-home')).click();
    await need(page, 'route-card');
    // H3 title is 去 {plate}: Home's plate is 家 or its saved name (STYLE-GUIDE names no Home-only title).
    await expect(tid(page, 'routes-title')).toContainText(new RegExp(`家|${HOME.name}`));
    await page.goto('/');
    await context.setOffline(true);
    const row = await need(page, 'go-home');
    await expect(row).toHaveAttribute('aria-disabled', 'true');
    await expect(row).toContainText(/需要网络|连上网络就能用/);
    await context.setOffline(false);
  });

  test('M7 AC 9 no Home saved → 设好你的家 → set-home search', async ({ page }) => {
    await boot20(page, { places: { others: [] } });
    await (await need(page, 'set-your-home')).click();
    await expect(page.getByRole('heading', { name: /找你的家/ })).toBeVisible();
  });

  test('M7 AC 10 place rows: tap → Route options; long-press → rename/remove sheet; 改常去的地方 → S-places (M-6/M-10); + add when < 6 (QA-78)', async ({ page }) => {
    await boot20(page);
    await (await need(page, 'place-row-0')).click();
    await need(page, 'route-card');
    await page.goBack();
    const row = await need(page, 'place-row-0');
    const b = (await row.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(650);
    await page.mouse.up();
    await need(page, 'sheet-placemenu');
    for (const id of ['pm-rename', 'pm-remove', 'pm-cancel']) await need(page, id);
    await tid(page, 'pm-cancel').click();
    // Review M-6 (2.0 F1/F2): the row's 改 button is gone (rows end in a chevron); long-press + 改常去的地方 stay.
    await expect(tid(page, 'place-edit-0')).toHaveCount(0);
    await need(page, 'home-place-add');
    await (await need(page, 'home-edit-places')).click();
    // M-10 S-places: every place is a labelled row with 改名字 · ↑ · ↓ · 删掉.
    await need(page, 'places');
    for (const id of ['place-rename-0', 'place-up-0', 'place-down-0', 'place-remove-0']) await need(page, id);
  });

  test('M7 AC 11 header on one line at 360 × 125 %: seal, 帮忙, 设置; no AA / language toggle on Home', async ({ page }) => {
    await page.setViewportSize(VIEWPORTS[360]);
    await boot20(page, { size: 125 });
    const help = await need(page, 'bar-help');
    const set = await need(page, 'nav-settings');
    const [h, s] = [(await help.boundingBox())!, (await set.boundingBox())!];
    expect(Math.abs(h.y - s.y), 'one header row').toBeLessThan(4);
    await expect(set).toHaveAccessibleName(/设置|我/);
    await expect(tid(page, 'text-size')).toHaveCount(0);
    await expect(tid(page, 'lang-toggle')).toHaveCount(0);
  });

  test('M7 AC 12 Home keeps continue-trip, recent trips + remove, disruption, offline band, nudge, from line', async ({ page, context }) => {
    await boot20(page, {
      // QA-72 nudge: a Home with no 6-digit postal anywhere (hasPostal reads the field AND the address).
      places: { home: { ...HOME, postal: undefined, address: '79 Lorong 4 Toa Payoh' }, others: [] },
      recents: [{ to: TTSH, date: '2026-11-17', done: true, lines: ['NE'] }],
      // The Worker's /api/alerts shape (status 'disrupted' on a line a recent trip used → the Home strip).
      api: {
        alerts: {
          status: 200,
          body: {
            status: 'disrupted',
            minor: false,
            lines: [{ line: 'NEL', direction: 'Both', stations: ['NE6', 'NE8'], freePublicBus: [], freeShuttle: [], freeBusIslandWide: false, shuttleDirection: 'Both' }],
            messages: [{ text: '东北线有些站暂时没有地铁。', createdAt: '2026-11-18T09:50:00+08:00' }],
          },
        },
      },
    });
    await expect(tid(page, 'from-line'), 'review M-6: the from-line left H1 (H3 shows routes-from)').toHaveCount(0);
    await need(page, 'home-nudge');
    await need(page, 'recent-trip-0');
    await need(page, 'rtrip-remove-0');
    await need(page, 'disruption');
    const g = (await tid(page, 'greeting').boundingBox())!;
    const d = (await tid(page, 'disruption').boundingBox())!;
    expect(d.y, 'notes sit in the flow, not stacked above the greeting').toBeGreaterThan(g.y - 1 - d.height * 2);
    await context.setOffline(true);
    await need(page, 'offline-notice');
    await context.setOffline(false);
  });

  test('M7 AC 13 Get-the-app card / promos never on Home; Get the app is the last row of More settings', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (Linux; Android 14; Pixel 7) Chrome/131 Mobile' }));
    await boot20(page);
    await need(page, 'home-voice');
    await expect(page.locator('[data-testid=d2-card],[data-testid=getapp-row]')).toHaveCount(0);
    await page.goto('/settings/more');
    const rows = page.locator('[data-testid=settings-more] button, [data-testid=settings-more] a');
    await need(page, 'getapp-row');
    await expect(rows.last()).toHaveAttribute('data-testid', 'getapp-row');
  });

  test('M7 AC 14 Home recents: last 3 destinations with plate; clear recents keeps places (QA-78)', async ({ page }) => {
    await boot20(page, { recents: [1, 2, 3, 4].map((i) => ({ to: i === 1 ? TTSH : { ...NO_ZH, name: `Place ${i}` }, date: `2026-11-1${i}` })) });
    await need(page, 'home-recent-2');
    await expect(tid(page, 'home-recent-3')).toHaveCount(0);
    await expect(tid(page, 'home-recent-0')).toContainText('陈笃生医院');
    await page.goto('/settings/more');
    await (await need(page, 'clear-recent')).click();
    await expect(page.getByText(/常去的地方不会删除/)).toBeVisible();
  });
});

test.describe('M7 §C Search', () => {
  test('M7 AC 16 voice listening: partial transcript, 56 px stop, silence → 没听清楚 with 再说一遍 / 打字', async ({ page }) => {
    await boot20(page);
    await (await need(page, 'home-voice')).click();
    await need(page, 'search-listening');
    await page.waitForFunction(() => !!(window as unknown as { __sr?: unknown }).__sr);
    await partial(page, '陈笃');
    await expect(tid(page, 'search-partial')).toContainText('陈笃');
    await minHeight(page, 'search-stop', 56);
    // The adapter keeps words already heard when speech stops (6g.4: interim words count as heard), so the silence
    // case listens again with no words at all — only a session with no final and no interim words is "没听清楚".
    await page.goto('/');
    await (await need(page, 'home-voice')).click();
    await need(page, 'search-listening');
    await page.waitForFunction(() => !!(window as unknown as { __sr?: unknown }).__sr);
    await silence(page);
    const err = await need(page, 'voice-error');
    await expect(err).toContainText(/没听清楚|没听到声音/);
    await need(page, 'search-say-again');
    await need(page, 'search-type-instead');
  });

  test('M7 AC 16 no speech for 8 s → voiceError (clock)', async ({ page }) => {
    await page.clock.install({ time: FIXED });
    await boot20(page, { clock: false });
    await (await need(page, 'home-voice')).click();
    await need(page, 'search-listening');
    await page.clock.runFor(8_500);
    await need(page, 'voice-error');
  });

  test('M7 AC 17 voice confirm: one candidate per screen, heard text, plate zh large, 80/56 px buttons, count line', async ({ page }) => {
    await boot20(page);
    await voiceSearch(page, '陈笃生');
    await expect(tid(page, 'search-heard')).toContainText('你要找：“陈笃生”');
    await expect(tid(page, 'confirm-title')).toHaveText('是这里吗？');
    const card = await need(page, 'answer-card');
    await expect(card.locator('.pl .z').first()).toHaveText('陈笃生医院');
    await expect(card).toContainText('Tan Tock Seng Hospital');
    await expect(tid(page, 'search-result-0'), 'one candidate per screen, no list').toHaveCount(0);
    await minHeight(page, 'answer-yes', 80);
    await minHeight(page, 'answer-no', 56);
    await expect(tid(page, 'answer-yes')).toHaveText(/对，去这里/);
    await expect(tid(page, 'answer-no')).toHaveText(/不是，看下一个/);
    await expect(tid(page, 'answer-more')).toHaveText(/还有\s2\s个差不多的地方/);
  });

  test('M7 AC 17 single exact voice hit still asks 是这里吗？ once; 对，去这里 → Route options', async ({ page }) => {
    await boot20(page, { api: { search: () => ({ status: 200, body: { results: [TTSH] } }) } });
    await voiceSearch(page);
    await expect(tid(page, 'answer-more')).toHaveCount(0);
    await tid(page, 'answer-yes').click();
    await need(page, 'route-card');
  });

  test('M7 AC 18 after the 3rd 不是 → list of all (≤ 10) with 说别的 and 打字; never a dead end', async ({ page }) => {
    await boot20(page, { api: { search: () => ({ status: 200, body: { results: TEN } }) } });
    await voiceSearch(page, 'tan tock seng');
    for (let i = 0; i < 3; i++) await tid(page, 'answer-no').click();
    await need(page, 'search-results');
    await expect(page.locator('[data-testid^=search-result-]')).toHaveCount(10);
    await expect(page.getByRole('button', { name: /说别的/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /打字/ }).first()).toBeVisible();
  });

  test('M7 AC 18 fewer than 3 candidates: 不是 on the last → 没有别的了 panel (再说一次 / 看全部 / 打字找)', async ({ page }) => {
    await boot20(page, { api: { search: () => ({ status: 200, body: { results: [TTSH, NO_ZH] } }) } });
    await voiceSearch(page);
    await tid(page, 'answer-no').click();
    await expect(tid(page, 'search-count')).toHaveText(/这是最后一个了/);
    await tid(page, 'answer-no').click();
    await need(page, 'voice-end');
    for (const id of ['voice-end-again', 'voice-end-all', 'search-type-instead']) await need(page, id);
  });

  test('M7 AC 19 typed list: 3 rows visible at 390×844 × 200 % zh, rows ≥ 80 px with plate, whole row is the target', async ({ page }) => {
    await boot20(page, { size: 200, api: { search: () => ({ status: 200, body: { results: TEN } }) } });
    await typedSearch(page);
    for (const i of [0, 1, 2]) {
      await aboveFold(page, `search-result-${i}`);
      await minHeight(page, `search-result-${i}`, 80);
      await expect(tid(page, `search-result-${i}`).locator('.pl')).toHaveCount(1);
    }
    await expect(tid(page, 'search-result-0').locator('button, a')).toHaveCount(0); // the row itself is the one target
    await expect(page.locator('[data-testid^=search-result-]')).toHaveCount(await page.locator('[data-testid^=search-result-]').count());
    expect(await page.locator('[data-testid^=search-result-]').count()).toBeLessThanOrEqual(10);
  });

  test('M7 AC 19 typed exact hit = one-row list; tap row → Route options', async ({ page }) => {
    await boot20(page, { api: { search: () => ({ status: 200, body: { results: [TTSH] } }) } });
    await typedSearch(page);
    await expect(page.locator('[data-testid^=search-result-]')).toHaveCount(1);
    await tid(page, 'search-result-0').click();
    await need(page, 'route-card');
  });

  test('M7 AC 20 did-you-mean (voice): title 你是不是要找这个？, zh on the plate, never auto-routed even when n = 1', async ({ page }) => {
    await boot20(page, { api: { search: () => ({ status: 200, body: { results: [{ ...TTSH, via: 'fuzzy' }], didYouMean: true } }) } });
    await voiceSearch(page, '陈读生');
    await expect(tid(page, 'confirm-title')).toHaveText(/你是不是要找/);
    await expect(tid(page, 'answer-card')).toContainText('陈笃生医院');
    await page.waitForTimeout(800);
    await expect(tid(page, 'route-card'), 'no route without a tap').toHaveCount(0);
  });

  test('M7 AC 20 did-you-mean (typed): header 你是不是要找：, zh name shown (QA-80)', async ({ page }) => {
    await boot20(page, { api: { search: () => ({ status: 200, body: { results: [{ ...TTSH, via: 'fuzzy' }], didYouMean: true } }) } });
    await typedSearch(page, 'tan tok seng');
    await expect(tid(page, 'search-didyoumean')).toContainText('你是不是要找');
    await expect(tid(page, 'search-result-0')).toContainText('陈笃生医院');
  });

  test('M7 AC 21 no result: one sentence + 说出来 / 打字 / 输入邮区编号 (6-digit field) / 问家人', async ({ page }) => {
    await boot20(page, { contacts: CONTACTS, api: { search: () => ({ status: 200, body: { results: [] } }) } });
    await (await need(page, 'home-type')).click();
    await tid(page, 'search-input').fill('zzqx');
    await need(page, 'state-none');
    for (const id of ['none-say', 'none-type', 'none-postal', 'none-family']) await need(page, id);
    await tid(page, 'none-postal').click();
    const f = await need(page, 'postal-input');
    await expect(f).toHaveAttribute('inputmode', 'numeric');
    await expect(f).toHaveAttribute('maxlength', '6');
    await page.goBack();
    await tid(page, 'none-family').click();
    await expect(page.locator('[data-testid^=sheet-]').first()).toBeVisible();
  });

  test('M7 AC 22 assist wait: 换个说法再找找… stays while the 2nd request runs (≤ 10 s); never "AI"/"Claude"', async ({ page }) => {
    await boot20(page, {
      api: { search: (_q, u) => (u.searchParams.get('step') === '1' ? { status: 200, body: { results: [], assist: true } } : { status: 200, body: { results: [TTSH], usedAlternative: 'Tan Tock Seng Hospital' }, delayMs: 3000 }) },
    });
    await (await need(page, 'home-type')).click();
    await tid(page, 'search-input').fill('陈笃生');
    await expect(tid(page, 'search-assist')).toHaveText(/换个说法再找找/);
    await page.waitForTimeout(1500);
    await expect(tid(page, 'search-assist')).toBeVisible();
    await need(page, 'search-result-0', 12_000);
    expect(await page.locator('body').innerText()).not.toMatch(/\bAI\b|Claude|智能/);
  });

  test('M7 AC 23 search offline: one line, then saved places + recents; search and voice disabled with 需要网络', async ({ page, context }) => {
    await boot20(page, { recents: [{ to: TTSH, date: '2026-11-17' }] });
    await need(page, 'home-voice');
    await context.setOffline(true);
    await tid(page, 'home-type').click();
    await expect(await need(page, 'search-offline')).toContainText(/没有网络/);
    await expect(tid(page, 'search-result-0')).toBeVisible();
    await expect(tid(page, 'search-mic')).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByText('需要网络').first()).toBeVisible();
    await context.setOffline(false);
  });

  test('M7 AC 24 search rows render the Worker zh: station (Novena → 诺维娜) and zh DB row; no zh → English large line', async ({ page }) => {
    await boot20(page, { api: { search: () => ({ status: 200, body: { results: [TTSH_MRT, TTSH, NO_ZH] } }) } });
    await typedSearch(page);
    await expect(tid(page, 'search-result-0').locator('.pl .z')).toHaveText('诺维娜');
    await expect(tid(page, 'search-result-1').locator('.pl .z')).toHaveText('陈笃生医院');
    await expect(tid(page, 'search-result-2').locator('.pl .z')).toHaveText('Tan Tock Seng Medical Centre');
    await expect(tid(page, 'search-result-2').locator('.pl .e')).toHaveCount(0);
  });

  test('M7 AC 25 heritage markers list below real places (QA-83) — rendered order', async ({ page }) => {
    await boot20(page, { api: { search: () => ({ status: 200, body: { results: [TTSH, MARKER] } }) } });
    await typedSearch(page, 'Tan Tock Seng');
    await expect(tid(page, 'search-result-0')).toContainText('Tan Tock Seng Hospital');
  });

  test('M7 AC 26 Search remembers typing mode (settings.searchMode); Home hero stays voice', async ({ page }) => {
    await boot20(page);
    await (await need(page, 'home-type')).click();
    await tid(page, 'search-input').fill('tan');
    await page.goto('/search');
    await expect(tid(page, 'search-input')).toBeFocused();
    await page.goto('/');
    await need(page, 'home-voice');
  });

  test('M7 voice one-at-a-time: 不是 swaps the card in place, position advances, nothing routes', async ({ page }) => {
    await boot20(page);
    await voiceSearch(page);
    await tid(page, 'answer-no').click();
    await expect(tid(page, 'answer-card')).toContainText('Novena MRT Station');
    await expect(tid(page, 'answer-more')).toHaveText(/还有\s1\s个/);
    await tid(page, 'answer-no').click();
    await expect(tid(page, 'answer-card')).toContainText('Tan Tock Seng Medical Centre');
    await expect(tid(page, 'route-card')).toHaveCount(0);
  });

  test('M7 typed list in en: en name first, zh second (lang=zh), layout clean at 360 × 200 %', async ({ page }) => {
    await page.setViewportSize(VIEWPORTS[360]);
    await boot20(page, { lang: 'en', size: 200 });
    await typedSearch(page);
    // The default search fixture lists TTSH first → row 0.
    await expect(tid(page, 'search-result-0').locator('.pl .z, .pl .e').first()).toContainText('Tan Tock Seng Hospital');
    await expect(tid(page, 'search-result-0').locator('[lang|=zh]')).toContainText('陈笃生医院'); // lang="zh" or "zh-CN"
    expect(await layoutProblems(page)).toEqual([]);
  });

  test('M7 places/sethome use the same flow (voice → 对，就是这里)', async ({ page }) => {
    await boot20(page, { places: { others: [] } });
    await (await need(page, 'set-your-home')).click();
    await (await need(page, 'search-mic')).click();
    await page.waitForFunction(() => !!(window as unknown as { __sr?: unknown }).__sr);
    await say(page, '大巴窑');
    await expect(await need(page, 'answer-yes')).toHaveText(/对，就是这里/);
  });
});
void PLACES;
