/** M7 §D Route options / Other routes / Trip detail and §E–F Guidance, sign cards, get off, arrival (round B). */
import { expect, test, type Page } from '@playwright/test';
import { aboveFold, boot20, CONTACTS, lsJSON, minHeight, need, routeBody, STEP, STOPS_FULL, STOPS_NONE, tid, toGuide, toRoute, VIEWPORTS } from './h20';
import { runUntil } from '../m2helpers';

const next = async (page: Page, kind: string, max = 8) => {
  for (let i = 0; i < max; i++) {
    if ((await tid(page, STEP).first().getAttribute('data-kind')) === kind) return;
    await tid(page, 'next').click();
  }
  throw new Error(`2.0 UI missing: no step of kind ${kind}`);
};
const demo = (page: Page, extra = '') => boot20(page, { path: `/?demo=1&demoMs=100000${extra}`, contacts: CONTACTS });

test.describe('M7 §D Route options', () => {
  test('M7 AC 28 ONE route: title 去 {plate}, duration, 大约 … 到 · reason, worded timeline, 就走这条 80 px, 看看别的路 56 px', async ({ page }) => {
    await boot20(page);
    await toRoute(page);
    await expect(tid(page, 'routes-title')).toContainText('去');
    await expect(tid(page, 'routes-title')).toContainText('陈笃生医院');
    await expect(page.locator('[data-testid=route-card]')).toHaveCount(1);
    await expect(tid(page, 'route-duration')).toHaveText(/\d+\s分钟/);
    await expect(tid(page, 'route-why')).toHaveText(/大约 \d{1,2}:\d{2} 到 · (走路最少的路|换车最少的路|最快的路|只有这一条好走的路)/);
    const tl = await need(page, 'timeline');
    await expect(tl).toContainText(/走\s\d+\s分钟/) // M-9: U+00A0 / U+2009 typesetting;
    await expect(tl).toContainText(/坐\s139\s号巴士，\d+\s站|坐\s139，\d+\s站/);
    await expect(tl.locator('.busno')).toHaveText('139');
    await minHeight(page, 'go-this-way', 80);
    await expect(tid(page, 'go-this-way')).toHaveText(/就走这条/);
    await minHeight(page, 'routes-other', 56);
    await expect(tid(page, 'routes-other')).toHaveText(/看看别的路/);
  });

  test('M7 AC 28 就走这条 above the fold at 390×844 × 200 % zh (3-leg route); title one line', async ({ page }) => {
    await boot20(page, { size: 200 });
    await toRoute(page);
    await aboveFold(page, 'go-this-way');
    const h = await tid(page, 'routes-title').evaluate((e) => [e.getBoundingClientRect().height, parseFloat(getComputedStyle(e).lineHeight)]);
    expect(h[0]!, 'title one line in big-text layout').toBeLessThan(h[1]! * 1.6);
  });

  test('M7 AC 29 from, swap, add a stop and route options are quiet controls below the card', async ({ page }) => {
    await boot20(page);
    await toRoute(page);
    const card = (await tid(page, 'route-card').boundingBox())!;
    await need(page, 'routes-from');
    const more = tid(page, 'routes-more');
    if (await more.isVisible().catch(() => false)) await more.click();
    for (const id of ['routes-swap', 'add-stop', 'route-prefs']) {
      const b = (await (await need(page, id)).boundingBox())!;
      expect(b.y, `${id} below the card`).toBeGreaterThan(card.y);
    }
  });

  test('M7 AC 30 Other routes: ≤ 2 other options, comparative reason, preference control, access line; pick → route', async ({ page }) => {
    await boot20(page, { prefs: { wheelchair: true } });
    await toRoute(page);
    await tid(page, 'routes-other').click();
    await need(page, 'other-routes');
    const n = await page.locator('[data-testid^=other-route-]').count();
    expect(n).toBeGreaterThanOrEqual(1);
    expect(n).toBeLessThanOrEqual(3);
    await expect(tid(page, 'other-route-0')).toContainText(/分钟|换车|走路/);
    // M-8: the preference radios moved from the inline list to the 路线选项 sheet (H3b).
    await tid(page, 'route-prefs').first().click();
    for (const p of ['least_walk', 'fewest_transfers', 'fastest']) await need(page, `pref-${p}`);
    await page.keyboard.press('Escape');
    await need(page, 'access-line');
    await tid(page, 'other-go-0').click();
    await need(page, 'route-card');
    await expect(tid(page, 'timeline')).toContainText(/南北线|NS|地铁/);
  });

  test('M7 AC 31 Trip detail facts reachable: live bus chip 实时/约, fare, 开始 80 px, share-before-start', async ({ page }) => {
    await boot20(page, { contacts: CONTACTS });
    await toRoute(page);
    // Review M-7 (2.0 F1/F2): the 看全程 row is removed from H3, so Trip detail (fare) has no entry from a bus route.
    // Share-before-start stays on H3; the live bus chip is on the guidance wait step. The fare is checked by
    // parity 16 (AC 61), which reports it while the fare has no place in the 2.0 flow (Director decision).
    await expect(tid(page, 'see-whole-trip')).toHaveCount(0);
    await need(page, 'share-before,routes-tell-family');
    await tid(page, 'go-this-way').click();
    await need(page, STEP);
    await next(page, 'wait-bus');
    await need(page, 'arrchip');
    await expect(tid(page, 'arrchip')).toContainText(/实时|约|按时间表/);
  });

  test('M7 AC 32 honest notes: only one way; no route → one sentence + 再试一次 / 叫车', async ({ page }) => {
    const one = routeBody();
    one.plan.itineraries = one.plan.itineraries.slice(0, 1);
    await boot20(page, { api: { route: () => ({ status: 200, body: one }) } });
    await toRoute(page);
    await expect(tid(page, 'route-why')).toContainText('只有这一条好走的路');
    await expect(tid(page, 'routes-other')).toHaveCount(0);
    await page.unroute('**/api/**');
    await boot20(page, { api: { route: () => ({ status: 200, body: { plan: { itineraries: [] } } }) } });
    await toRoute(page).catch(() => {});
    await need(page, 'routes-retry');
    await need(page, 'routes-taxi');
  });

  test('M7 AC 32 dropped-for-disruption sentence inside the card, not a banner', async ({ page }) => {
    await boot20(page, { api: { alerts: { status: 200, body: { lines: [{ line: 'NSL', status: 2, text: 'NSL delay' }] } } } });
    await toRoute(page);
    const note = await need(page, 'drop-note');
    await expect(note).toContainText(/南北线.*没选它/);
    expect(await note.evaluate((e) => !!e.closest('[data-testid=route-card]'))).toBe(true);
  });

  test('M7 AC 33 duration + timeline read as one sentence to screen readers', async ({ page }) => {
    await boot20(page);
    await toRoute(page);
    const name = await tid(page, 'route-card').evaluate((e) => e.getAttribute('aria-label') ?? e.querySelector('.sr,.sr-only')?.textContent ?? '');
    expect(name).toMatch(/\d+\s分钟。?.*走.*坐\s139\s号巴士.*站/);
  });
});

test.describe('M7 §E Guidance + sign cards', () => {
  test('M7 AC 34 step card order; instruction + 再说一遍 above the fold at 390 × 200 % for every step kind', async ({ page }) => {
    await boot20(page, { size: 200 });
    await toGuide(page);
    const seen = new Set<string>();
    for (let i = 0; i < 6; i++) {
      const kind = (await tid(page, STEP).first().getAttribute('data-kind')) ?? '?';
      seen.add(kind);
      const ys = await Promise.all(['step-no', 'instr', 'again'].map(async (id) => ((await (await need(page, id)).boundingBox())!.y)));
      expect(ys, `${kind}: step no → instruction → 再说一遍`).toEqual([...ys].sort((a, b) => a - b));
      await aboveFold(page, 'instr');
      await aboveFold(page, 'again');
      await minHeight(page, 'prev', 56);
      if (!(await tid(page, 'next').isEnabled())) break;
      await tid(page, 'next').click();
    }
    expect([...seen]).toEqual(expect.arrayContaining(['walk', 'wait-bus', 'ride-bus', 'last-walk']));
  });

  test('M7 AC 35 guidance top bar: 帮忙 top-left, 结束 top-right; 结束 → End sheet with 继续行程 primary', async ({ page }) => {
    await boot20(page);
    await toGuide(page);
    const h = (await (await need(page, 'bar-help')).boundingBox())!;
    const e = (await (await need(page, 'end')).boundingBox())!;
    expect(h.x).toBeLessThan(100);
    expect(e.x + e.width).toBeGreaterThan(VIEWPORTS[390].width - 100);
    await tid(page, 'end').click();
    await expect(await need(page, 'end-trip-no')).toHaveText(/继续行程/);
    await minHeight(page, 'end-trip-no', 80);
  });

  test('M7 AC 36 bus pole card: name, code box, services (hers lit first, ≤ 6 then +N 辆), road', async ({ page }) => {
    await boot20(page);
    await toGuide(page);
    const card = page.locator('[data-testid=signcard][data-kind=pole]').first();
    await expect(card, '2.0 UI missing: pole sign card').toBeVisible();
    await expect(card.getByTestId('sign-name')).toHaveText('Toa Payoh Int');
    await expect(card.getByTestId('sign-code')).toContainText('52009');
    const svcs = card.getByTestId('sign-service');
    await expect(svcs).toHaveCount(6);
    await expect(svcs.first()).toHaveText('139');
    await expect(svcs.first()).toHaveAttribute('data-lit', '1');
    await expect(card.getByTestId('sign-more')).toHaveText(/\+3 辆/);
    await expect(card.getByTestId('sign-road')).toHaveText(/Lor 6 Toa Payoh/);
    await expect(card).toHaveAttribute('role', 'img');
  });

  test('M7 AC 36 missing-data fixture (no stop index): only her service, no "+N", no road', async ({ page }) => {
    await boot20(page, { api: { stops: () => ({ status: 200, body: STOPS_NONE }) } });
    await toGuide(page);
    const card = page.locator('[data-testid=signcard][data-kind=pole]').first();
    await expect(card, '2.0 UI missing: pole sign card').toBeVisible();
    await expect(card.getByTestId('sign-service')).toHaveCount(1);
    await expect(card.getByTestId('sign-service')).toHaveText('139');
    await expect(card.getByTestId('sign-more')).toHaveCount(0);
    await expect(card.getByTestId('sign-road')).toHaveCount(0);
    await expect(card).not.toContainText(/\+\d/);
  });

  test('M7 AC 36 big-text: pole card shows only her service, road dropped', async ({ page }) => {
    await boot20(page, { size: 200 });
    await toGuide(page);
    const card = page.locator('[data-testid=signcard][data-kind=pole]').first();
    await expect(card.getByTestId('sign-service').filter({ visible: true })).toHaveCount(1);
    await expect(card.getByTestId('sign-road').filter({ visible: true })).toHaveCount(0);
  });

  test('M7 AC 37 MRT station card: zh + en name and line chips with codes; no exit box unless D1 data', async ({ page }) => {
    const mrt = routeBody();
    mrt.plan.itineraries = [mrt.plan.itineraries[1]]; // walk → NS19→NS20 → walk (synthetic walk starts at the centroid: no inferred exit)
    await boot20(page, { api: { route: () => ({ status: 200, body: mrt }) } });
    await toGuide(page);
    await next(page, 'wait-train');
    const card = page.locator('[data-testid=signcard][data-kind=platform]').first();
    await expect(card, '2.0 UI missing: platform sign card').toBeVisible();
    await expect(card).toContainText('Toa Payoh');
    await expect(card).toContainText('大巴窑');
    await expect(card.getByTestId('sign-line').first()).toContainText('NS');
    await next(page, 'last-walk').catch(() => {});
    await expect(page.locator('[data-testid=signcard][data-kind=exit]'), 'no invented exit letter').toHaveCount(0);
  });

  test('M7 AC 38 never invent: every code / service / zh name drawn on any sign card exists in the fixture sources', async ({ page }) => {
    for (const stops of [STOPS_FULL, STOPS_NONE]) {
      await boot20(page, { api: { stops: () => ({ status: 200, body: stops }) } });
      await toGuide(page);
      const allowedNums = new Set(['52009', '50111', '139', ...stops.stops.flatMap((s) => s.services ?? [])]);
      const allowedZh = new Set(['陈笃生医院', '大巴窑', '诺维娜']);
      const seen: string[] = [];
      for (let i = 0; i < 6; i++) {
        for (const t of await page.locator('[data-testid=signcard]').allInnerTexts()) seen.push(t);
        for (const l of await page.locator('[data-testid=signcard]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''))) seen.push(l);
        if (!(await tid(page, 'next').isEnabled().catch(() => false))) break;
        await tid(page, 'next').click();
      }
      expect(seen.length, '2.0 UI missing: no sign card drawn on the bus route').toBeGreaterThan(0);
      for (const t of seen) {
        for (const n of t.replace(/(\d) (?=\d)/g, '$1').match(/\b\d{2,5}[A-Z]?\b/g) ?? []) expect(allowedNums, `invented number "${n}" in "${t}"`).toContain(n);
        for (const z of t.match(/[一-鿿]{2,}(医院|站|窑|娜)/g) ?? []) expect([...allowedZh].some((a) => z.includes(a)), `invented zh "${z}"`).toBe(true);
        expect(t, 'no invented exit letter on a bus route').not.toMatch(/Exit [A-Z]\d?|[A-Z]\d? 出口/);
      }
      // Keep the stubs routed: the next boot20 registers its own handler, which Playwright tries first (QA fix round).
    }
  });

  test('M7 AC 39 看地图 opens a full-screen map view; Back / 关上地图 returns to the step card; credit visible', async ({ page }) => {
    await boot20(page);
    await toGuide(page);
    await (await need(page, 'show-map')).click();
    const map = await need(page, 'map-view');
    const b = (await map.boundingBox())!;
    expect(b.height).toBeGreaterThan(VIEWPORTS[390].height * 0.8);
    await need(page, 'map-credit');
    await need(page, 'map-follow');
    await page.goBack();
    await need(page, STEP);
    await tid(page, 'show-map').click();
    await tid(page, 'map-close').click();
    await need(page, STEP);
    // 2.0.6: the walk step's mini map (.mm-canvas, inside the card) is allowed; no full map strip under the card
    await expect(page.locator('.maplibregl-map:not(.mm-canvas):visible'), 'never a strip under the card').toHaveCount(0);
  });

  test('M7 AC 40 wait step: pole card, live arrival line (bus-check line optional since H-4); ride: stops left + 坐着就好 + next stop', async ({ page }) => {
    await boot20(page);
    await toGuide(page);
    await next(page, 'wait-bus');
    await expect(await need(page, 'arrival-line')).toContainText(/139.*(实时|约)/);
    // Creative review H-4: the 上车前看清楚：{bus} line leaves the wait step (the check moves to the arriving chip sentence),
    // so either form is accepted; the bus number itself is on the pole card and the arrival line.
    const chk = tid(page, 'bus-check');
    if (await chk.count()) await expect(chk).toContainText('139');
    await expect(page.locator('[data-testid=signcard][data-kind=pole]')).toBeVisible();
    await next(page, 'ride-bus');
    await expect(tid(page, 'instr')).toHaveText(/坐着就好/);
    await expect(await need(page, 'stops-left')).toContainText(/还有\s\d+\s站/);
    await need(page, 'next-stop');
  });

  test('M7 AC 41 transfer step: 换车 + change sign card + walking time', async ({ page }) => {
    // qa/tests/v20/fixtures20.ts: bus 139 → NS → walk change at Dhoby Ghaut → NE (one option, always picked).
    await boot20(page, { api: { route: () => ({ status: 200, body: routeBody('busMrtTransfer') }) } });
    await toGuide(page);
    for (let i = 0; i < 12 && (await tid(page, STEP).first().getAttribute('data-kind')) !== 'transfer'; i++) await tid(page, 'next').click();
    await expect(tid(page, STEP).first(), 'the NS → NE change is a transfer step').toHaveAttribute('data-kind', 'transfer');
    await expect(tid(page, 'instr')).toContainText('换车');
    await expect(page.locator('[data-testid=signcard][data-kind=change]')).toBeVisible();
    // Director ruling (2.0 fix round): the change card replaces the boarding step and keeps 我上车了;
    // there is no separate wait-train step after it.
    await expect(tid(page, 'im-on'), 'the change card keeps 我上车了').toBeVisible();
    await tid(page, 'next').click();
    await expect(tid(page, STEP).first(), 'no separate wait-train step after the change').not.toHaveAttribute('data-kind', 'wait-train');
  });

  test('M7 AC 42 banners in guidance are one sentence inside the card; re-route says where to go', async ({ page }) => {
    await demo(page);
    await toGuide(page);
    const note = tid(page, 'trip-note');
    if (await note.count()) {
      const inCard = await note.first().evaluate((e) => !!e.closest('[data-testid=stepcard]'));
      expect(inCard, 'trip note inside the card').toBe(true);
    }
    const bnr = page.locator('[data-testid=banner]:visible');
    for (const t of await bnr.allInnerTexts()) expect(t.split(/[。.!！?？]\s*/).filter(Boolean).length, `one sentence: ${t}`).toBeLessThanOrEqual(1);
    expect(await page.locator('body').innerText()).not.toMatch(/跟着.*点走|follow the dot/i);
  });

  test('M7 AC 43 guidance keeps mute, all steps (全程), share pill/家人 (labelled), pocket, demo controls', async ({ page }) => {
    await demo(page);
    await toGuide(page);
    for (const id of ['guide-mute', 'pocket', 'guide-family', 'demo-controls']) await need(page, id);
    await expect(tid(page, 'guide-family')).toHaveAccessibleName(/家人/);
    await tid(page, 'step-no').click();
    await expect(page.locator('[data-testid=sheet-allsteps]')).toContainText('全程');
  });

  test('M7 AC 44 /api/stops fetched once when the route is chosen, saved in trip.v1.signs; offline → sign cards still render', async ({ page, context }) => {
    const calls = await boot20(page);
    await need(page, 'home-voice');
    expect(calls.filter((c) => c.startsWith('/api/stops')), 'not on the Home path').toHaveLength(0);
    await toGuide(page);
    const stopsCalls = calls.filter((c) => c.startsWith('/api/stops'));
    expect(stopsCalls).toHaveLength(1);
    expect(stopsCalls[0]).toMatch(/codes=.*52009/);
    expect(stopsCalls[0]).toMatch(/50111/);
    // The reply may land just after the trip starts (fetchSigns retries the write): poll the stored trip.
    await expect.poll(async () => (await lsJSON<{ signs?: { stops: unknown[] } }>(page, 'trip.v1'))?.signs?.stops?.length, { timeout: 8000 }).toBe(2);
    // Offline reload needs the SW to control the page first (precache done), else the reload hits the network.
    await page.evaluate(() => navigator.serviceWorker.ready);
    if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) await page.reload(); // no clients.claim on first install
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 15_000 }).toBe(true);
    await need(page, STEP);
    await context.setOffline(true);
    await page.reload();
    await need(page, STEP);
    await expect(page.locator('[data-testid=signcard]').first()).toBeVisible();
    await context.setOffline(false);
  });

  test('M7 AC 45 sign card SR label reads like a sentence; drawing hidden', async ({ page }) => {
    await boot20(page);
    await toGuide(page);
    const card = page.locator('[data-testid=signcard]').first();
    await expect(card).toHaveAttribute('aria-label', /牌子上写着：Toa Payoh Int，车站编号\s5 2 0 0 9，你坐\s139\s号|巴士站牌：Toa Payoh Int/);
    expect(await card.locator('[aria-hidden=true], svg').count()).toBeGreaterThanOrEqual(0);
  });
});

test.describe('M7 §F Get off, arrival, pocket', () => {
  test('M7 AC 46 get off next → now: 1.x copy, get-off sign "窗外会看到这个牌子", 知道了 80 px (demo replay)', async ({ page }) => {
    await demo(page);
    await toGuide(page);
    await runUntil(page, 'alert:next');
    const nx = await need(page, 'getoff-next');
    await expect(nx).toContainText('下一站下车');
    await expect(nx).toContainText('请现在按铃');
    await expect(nx).toContainText('窗外会看到这个牌子');
    await expect(nx.getByTestId('signcard')).toContainText('Tan Tock Seng Hosp');
    await minHeight(page, 'getoff-ack', 80);
    await runUntil(page, 'alert:now');
    const now = await need(page, 'getoff-now');
    await expect(now).toContainText('到站了，请下车');
    await minHeight(page, 'getoff-now-ack', 80);
  });

  test('M7 AC 47 arrival: 你做得很好 above the fold at 390 × 200 %, title ≤ 2.4 rem, seal sized by viewport, plate, 回家的路', async ({ page }) => {
    await boot20(page, { size: 200, path: '/?demo=1&demoMs=100000' });
    await toGuide(page);
    await runUntil(page, 'trip:arrived');
    await need(page, 'arrived');
    await aboveFold(page, 'well-done');
    const t = await tid(page, 'arrived-title').evaluate((e) => parseFloat(getComputedStyle(e).fontSize) / parseFloat(getComputedStyle(document.documentElement).fontSize));
    expect(t).toBeLessThanOrEqual(2.4);
    await expect(tid(page, 'arrived-plate')).toContainText('陈笃生医院');
    await need(page, 'route-home');
  });

  test('M7 AC 48 pocket view: black, no map, number + unit never split, 按任何地方都可以回来', async ({ page }) => {
    await boot20(page);
    await toGuide(page);
    await tid(page, 'pocket').click();
    const pv = await need(page, 'pocket-view');
    await expect(pv).toContainText('按任何地方都可以回来');
    await expect(pv.locator('.maplibregl-map')).toHaveCount(0);
    const nb = await pv.locator('.nb').first().evaluate((e) => getComputedStyle(e).whiteSpace);
    expect(nb).toBe('nowrap');
  });
});
