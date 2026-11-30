/**
 * QA 2.0.4 acceptance: owner night-taxi feedback (director-log 2026-11-30 rulings), on the RELEASE build with
 * hermetic stubs (independent of the Developer's e2e/night-taxi-204 on the gallery build).
 *  1. Night screen (stubbed `no_service_now`): Show the driver + Book with Grab + Book with CDG Zig inline; the driver
 *     card shows the TRIP destination (name, street address, postal), not Home, also while she stands at Home.
 *  2. Help sheet 叫车 row: reveals the taxi block inline (no navigation); its Show the driver = the trip destination
 *     during a trip/plan, Home with no trip (incl. a stale plan left in sessionStorage).
 *  3. 打 995: absent from the main help sheet (Home, night plan, guidance), last row of More help, confirm still works.
 *  4. Grab / CDG Zig Android intent URLs: well-formed, right packages. rc.3 (owner phone test, Director pick): Grab =
 *     variant 1 booking intent, drop-off = trip destination, no pick-up, NO Play Store fallback; no destination ->
 *     the empty booking screen intent. CDG Zig = launcher intent with an encoded Play Store fallback. The release
 *     build really navigates to them from the buttons on an Android UA.
 *
 * Privacy (owner rules): fixture places only (fictional Home Blk 79 Toa Payoh), no personal email, no owner
 * domains/URLs/IPs/hostnames. No request leaves the machine (all /api stubbed; intent navigations are captured).
 */
import { expect, test, type Page } from '@playwright/test';
import { boot20, HOME, need, openHelp, tid, toGuide, TTSH, typedSearch } from './h20';
import * as L from '../../../src/web/src/views/taxiLinks';

const AT_HOME = { latitude: HOME.lat + 0.00018, longitude: HOME.lng, accuracy: 10 }; // ≈ 20 m from Home
const NIGHT = { route: () => ({ status: 404, body: { error: { code: 'no_service_now', message: 'No trains or buses run at this time.' } } }) };

async function nightPlan(page: Page, lang: 'zh' | 'en' = 'zh') {
  await page.clock.setFixedTime(new Date('2026-11-30T03:24:00+08:00'));
  await boot20(page, { lang, clock: false, api: NIGHT });
  await typedSearch(page);
  await tid(page, 'search-result-0').click();
  return need(page, 'state-routes-late');
}

/** The driver card shows TTSH (the trip destination) in full, and nothing of Home. */
async function expectTripCard(page: Page) {
  await need(page, 'driver-card');
  await expect(tid(page, 'driver-name')).toHaveText(TTSH.name);
  await expect(tid(page, 'driver-addr')).toContainText('11 Jalan Tan Tock Seng');
  await expect(tid(page, 'driver-postal')).toHaveText(TTSH.postal);
  const card = (await tid(page, 'driver-card').innerText()).replace(/\s+/g, ' ');
  for (const h of [HOME.name, HOME.postal, 'Toa Payoh']) expect(card, `Home leaked into the driver card: ${h}`).not.toContain(h);
}
async function expectHomeCard(page: Page) {
  await need(page, 'driver-card');
  await expect(tid(page, 'driver-name')).toHaveText(HOME.name);
  await expect(tid(page, 'driver-postal')).toHaveText(HOME.postal);
}

/** Collect every URL the page tries to navigate to (renderer-initiated, incl. intent:/grab: that never load). */
async function navTap(page: Page) {
  const urls: string[] = [];
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.enable');
  cdp.on('Page.frameRequestedNavigation', (e: { url: string }) => urls.push(e.url));
  return urls;
}

test.describe('2.0.4 night taxi', () => {
  test.use({ geolocation: AT_HOME });

  for (const lang of ['zh', 'en'] as const)
    test(`1 night screen (${lang}): Show the driver + Grab + CDG inline; card = trip destination while at Home`, async ({ page }) => {
      const late = await nightPlan(page, lang);
      const want = lang === 'zh' ? ['给司机看地址', '用 Grab 叫车', '用 CDG Zig 叫车'] : ['Show the driver', 'Book with Grab', 'Book with CDG Zig'];
      for (const [i, id] of ['routes-driver', 'late-taxi-grab', 'late-taxi-cdg'].entries()) {
        await expect(late.getByTestId(id)).toBeVisible();
        await expect(late.getByTestId(id)).toHaveText(want[i]);
      }
      await expect(tid(page, 'routes-taxi')).toHaveCount(0);
      await expect(tid(page, 'sheet-help')).toHaveCount(0);
      await tid(page, 'routes-driver').click();
      await expectTripCard(page);
    });

  test('2a help 叫车 on the night plan: inline taxi block, no navigation; Show the driver = trip destination', async ({ page }) => {
    await nightPlan(page);
    await openHelp(page);
    const url = page.url();
    await expect(tid(page, 'help-taxi')).toHaveText('叫车');
    await expect(tid(page, 'htaxi-grab')).toHaveCount(0);
    await tid(page, 'help-taxi').click();
    await expect(tid(page, 'help-taxi')).toHaveAttribute('aria-expanded', 'true');
    for (const id of ['htaxi-driver', 'htaxi-grab', 'htaxi-cdg']) await expect(tid(page, 'sheet-help').getByTestId(id)).toBeVisible();
    expect(page.url()).toBe(url);
    await tid(page, 'htaxi-driver').click();
    await expectTripCard(page);
    await page.goBack();
    await need(page, 'sheet-help');
    await tid(page, 'help-driver').click();
    await expectTripCard(page);
  });

  test('2b help 叫车 during a running trip (guidance), at Home: Show the driver = trip destination', async ({ page }) => {
    await boot20(page);
    await toGuide(page);
    await openHelp(page);
    await expect(tid(page, 'help-995')).toHaveCount(0);
    await tid(page, 'help-taxi').click();
    await tid(page, 'htaxi-driver').click();
    await expectTripCard(page);
  });

  test('2c help 叫车 with no trip (Home, at Home): Show the driver = Home; a stale plan does not leak', async ({ page }) => {
    await boot20(page, { storage: {} });
    await page.evaluate((to) => sessionStorage.setItem('howtogo.plan', JSON.stringify({ from: null, to, options: [], selected: 0 })), TTSH);
    await page.reload();
    await need(page, 'home-voice');
    await openHelp(page);
    await tid(page, 'help-taxi').click();
    await tid(page, 'htaxi-driver').click();
    await expectHomeCard(page);
  });

  test('3 打 995: not in the main sheet (Home / night plan), last in More help, confirm works and cancels', async ({ page }) => {
    await nightPlan(page);
    await openHelp(page);
    await expect(tid(page, 'help-995')).toHaveCount(0);
    await expect(tid(page, 'sheet-help')).not.toContainText('995');
    await tid(page, 'help-more').click();
    await need(page, 'sheet-morehelp');
    const more = await tid(page, 'sheet-morehelp').locator('[data-testid^=help-]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
    expect(more.at(-1)).toBe('help-995');
    await tid(page, 'help-995').click();
    const yes = await need(page, 'call-995');
    const no = await need(page, 'no-995');
    await expect(yes).toBeVisible();
    await no.click();
    await expect(tid(page, 'call-995')).toHaveCount(0);
    // Home, no trip
    await page.goto('/');
    await openHelp(page);
    await expect(tid(page, 'help-995')).toHaveCount(0);
  });

  test('4b release build, Android UA: night Grab = booking intent to the trip destination; CDG = launcher intent', async ({ page }) => {
    const urls = await navTap(page);
    const late = await nightPlan(page);
    expect(await page.evaluate(() => navigator.userAgent)).toMatch(/Android/);
    await late.getByTestId('late-taxi-grab').click();
    await expect.poll(() => urls.find((u) => u.startsWith('intent:')) ?? '').toMatch(/^intent:\/\/open\?screenType=BOOKING&dropOffLatitude=1\.32/);
    const grab = urls.find((u) => u.startsWith('intent:'))!;
    expect(grab).toMatch(/#Intent;scheme=grab;package=com\.grabtaxi\.passenger;end$/);
    for (const no of ['browser_fallback_url', 'play.google.com', 'pickUp', HOME.name, HOME.postal, 'Toa Payoh']) expect(grab).not.toContain(no);
    await late.getByTestId('late-taxi-cdg').click();
    await expect.poll(() => urls.filter((u) => u.startsWith('intent:')).at(-1) ?? '').toBe(L.launcherIntent(L.CDG_PKG));
    const cdg = urls.filter((u) => u.startsWith('intent:')).at(-1)!;
    for (const leak of [TTSH.name, TTSH.postal, 'Tan', String(TTSH.lat), String(TTSH.lng).slice(0, 6), 'dropOff', 'pickUp']) expect(cdg).not.toContain(leak);
  });
});

/** Parse `intent:[//host?query]#Intent;k=v;…;end` (Chrome's format). */
function parseIntent(u: string) {
  const m = /^intent:(\/\/[^#]*)?#Intent;(.*);end$/.exec(u);
  if (!m) return null;
  const kv: Record<string, string> = {};
  for (const part of m[2].split(';')) {
    const i = part.indexOf('=');
    if (i <= 0) return null;
    kv[part.slice(0, i)] = part.slice(i + 1);
  }
  return { data: m[1] ?? '', kv };
}

test.describe('2.0.4 taxi link format (pure, shipped taxiLinks.ts)', () => {
  const DEST = { name: 'Tan Tock Seng Hospital', address: '11 Jalan Tan Tock Seng Singapore 308433', lat: TTSH.lat, lng: TTSH.lng };
  const FROM = { lat: HOME.lat, lng: HOME.lng };

  test('4a Android intents: Grab booking intent (no fallback), CDG launcher with encoded Play fallback', async () => {
    expect(L.GRAB_PKG).toBe('com.grabtaxi.passenger');
    expect(L.CDG_PKG).toBe('com.codigo.comfort');
    expect(L.GRAB_ANDROID_VARIANT).toBe('booking-intent');
    const grab = L.grabLink('android', { to: DEST, from: FROM });
    const nodest = L.grabLink('android', { from: FROM });
    const cdg = L.cdgLink('android');
    // Grab with a destination: variant 1, drop-off only (Grab picks up at its own GPS), no fallback.
    expect(grab.probe).toBe(true);
    const g = parseIntent(grab.href)!;
    expect(g, grab.href).not.toBeNull();
    expect(g.kv).toEqual({ scheme: 'grab', package: L.GRAB_PKG });
    expect(g.data).toMatch(/^\/\/open\?screenType=BOOKING&dropOffLatitude=1\.321350&dropOffLongitude=103\.846500&dropOffAddress=/);
    expect(new URLSearchParams(g.data.split('?')[1]).get('dropOffAddress')).toBe(DEST.address);
    expect(grab.href).not.toContain('pickUp');
    expect(grab.href).not.toContain('intent://open#'); // the 2.0.3 flash-and-close form
    // Grab without a destination: the empty booking screen (variant 6), no fallback.
    expect(nodest).toEqual({ href: 'intent://open?screenType=BOOKING#Intent;scheme=grab;package=com.grabtaxi.passenger;end', probe: true });
    for (const v of L.GRAB_VARIANTS)
      for (const h of [L.grabAndroidHref(v, DEST, FROM), L.grabAndroidHref(v)]) {
        expect(h).not.toContain('browser_fallback_url');
        expect(h).not.toContain('play.google.com');
      }
    // CDG Zig: launcher, MAIN + LAUNCHER, no data, encoded Play Store fallback with no destination.
    const p = parseIntent(cdg)!;
    expect(p.kv.package).toBe(L.CDG_PKG);
    expect(p.data).toBe('');
    expect(p.kv.action).toBe('android.intent.action.MAIN');
    expect(p.kv.category).toBe('android.intent.category.LAUNCHER');
    const fb = p.kv['S.browser_fallback_url'];
    expect(fb).not.toMatch(/[;#&=?:/ ]/);
    expect(decodeURIComponent(fb)).toBe(`https://play.google.com/store/apps/details?id=${L.CDG_PKG}`);
    expect(cdg).not.toMatch(/Tan|308433|1\.32|1\.33/);
  });

  test('4c iOS / desktop targets', async () => {
    expect(L.grabLink('ios', { to: DEST })).toEqual({ href: 'grab://', probe: true });
    expect(L.grabLink('other', { to: DEST })).toEqual({ href: L.GRAB_WEB, probe: false });
    expect(L.cdgLink('ios')).toBe('https://apps.apple.com/sg/app/cdg-zig/id954951647');
    expect(L.cdgLink('other')).toBe(L.CDG_WEB);
    expect(L.taxiOs('Mozilla/5.0 (Linux; Android 14; Pixel 7)')).toBe('android');
    expect(L.taxiOs('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)')).toBe('ios');
  });
});
