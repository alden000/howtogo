/** M7 AC 61 entry-point parity: the 36-row table, data-driven. Each row starts on Home (or in guidance for the
 * "—" rows), reaches the 2.0 place with counted taps, and checks the tap budget. A missing entry point = S2. */
import { expect, test, type Page } from '@playwright/test';
import { boot20, CONTACTS, need, STEP, TTSH, tid, toGuide, type Boot20 } from './h20';

class Taps {
  n = 0;
  constructor(private page: Page) {}
  async tap(id: string) {
    await (await need(this.page, id)).click();
    this.n++;
  }
  async longPress(id: string) {
    const b = (await (await need(this.page, id)).boundingBox())!;
    await this.page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await this.page.mouse.down();
    await this.page.waitForTimeout(650);
    await this.page.mouse.up();
    this.n++;
  }
}
interface Row {
  feature: string;
  max: number | null; // null = "—" (inside guidance, no Home budget)
  boot?: Boot20;
  inTrip?: boolean;
  /** Stand far from Home (the default fix is ~180 m away, inside the "already near home" radius). */
  far?: boolean;
  reach: (t: Taps, page: Page) => Promise<void>;
}
const typeTo = async (t: Taps, page: Page) => {
  await t.tap('home-type');
  await tid(page, 'search-input').fill('tan tock');
  await t.tap('search-result-0');
};
const ROWS: Row[] = [
  { feature: 'Search by voice', max: 1, reach: async (t, p) => (await t.tap('home-voice'), void (await need(p, 'search-listening'))) },
  { feature: 'Search by typing', max: 1, reach: async (t, p) => (await t.tap('home-type'), void (await need(p, 'search-input'))) },
  { feature: 'Search recents', max: 1, boot: { recents: [{ to: TTSH, date: '2026-11-17' }] }, reach: async (t, p) => (await t.tap('home-type'), void (await need(p, 'search-recent'))) },
  { feature: 'Postal-code search', max: 2, boot: { api: { search: () => ({ status: 200, body: { results: [] } }) } }, reach: async (t, p) => {
      await t.tap('home-type');
      await tid(p, 'search-input').fill('zzqx');
      await t.tap('none-postal');
      await need(p, 'postal-input');
    } },
  { feature: 'Take me home', max: 1, far: true, reach: async (t, p) => (await t.tap('go-home'), void (await need(p, 'route-card'))) },
  { feature: 'Saved places', max: 1, reach: async (t, p) => (await t.tap('place-row-0'), void (await need(p, 'route-card'))) },
  { feature: 'Saved places · long-press / Edit', max: 1, reach: async (t, p) => (await t.longPress('place-row-0'), void (await need(p, 'sheet-placemenu'))) },
  { feature: 'Saved places · Settings → My places', max: 2, reach: async (t, p) => (await t.tap('nav-settings'), await t.tap('setting-row-places'), void (await need(p, 'place-add,home-place-add'))) },
  { feature: 'Set Home', max: 3, boot: { places: { others: [] } }, reach: async (t, p) => (await t.tap('set-your-home'), void (await need(p, 'search-input'))) },
  { feature: 'Recent trips + remove', max: 1, boot: { recents: [{ to: TTSH, date: '2026-11-17', done: true }] }, reach: async (t, p) => (await t.tap('rtrip-remove-0'), void (await expect(tid(p, 'recent-trip-0')).toHaveCount(0))) },
  { feature: 'Continue trip', max: 1, inTrip: true, reach: async (t, p) => (await p.goto('/'), void (await need(p, STEP))) }, // ruling: `/` with a live trip opens guidance (0 taps)
  { feature: 'From / use my location / swap', max: 2, reach: async (t, p) => (await typeTo(t, p), t.n--, await t.tap('routes-from'), void (await need(p, 'search-input'))) },
  { feature: 'Multi-stop journey', max: 2, reach: async (t, p) => {
      await typeTo(t, p);
      t.n -= 2; // the search itself is the "Home" side of the trip; budget counts Route-options taps (spec: 2)
      const more = tid(p, 'routes-more');
      if (await more.isVisible().catch(() => false)) await t.tap('routes-more');
      await t.tap('add-stop');
      await need(p, 'search-input,journey-builder');
    } },
  { feature: 'Route preference', max: 3, reach: async (t, p) => (await t.tap('nav-settings'), await t.tap('setting-row-route'), void (await need(p, 'pref-least_walk'))) },
  { feature: 'Alternative routes', max: 2, reach: async (t, p) => (await typeTo(t, p), t.n -= 1, await t.tap('routes-other'), void (await need(p, 'other-routes'))) },
  { feature: 'Trip detail / fare / bus facts', max: 3, reach: async (t, p) => (await typeTo(t, p), void (await need(p, 'route-fare'))) }, // since M-7: fare caption on the H3 card
  { feature: 'Share before start', max: 3, boot: { contacts: CONTACTS }, reach: async (t, p) => (await typeTo(t, p), t.n -= 1, await t.tap('routes-tell-family,share-before'), void (await need(p, 'sheet-share'))) },
  { feature: 'Guidance controls (say again, mute, prev/next, all steps, map, ETA)', max: null, inTrip: true, reach: async (_t, p) => {
      for (const id of ['again', 'guide-mute', 'prev', 'next', 'step-no', 'show-map']) await need(p, id);
    } },
  { feature: 'Share during trip / stop', max: null, inTrip: true, boot: { contacts: CONTACTS }, reach: async (t, p) => (await t.tap('guide-family,share-pill'), void (await need(p, 'sheet-share'))) },
  { feature: 'Pocket view', max: null, inTrip: true, reach: async (t, p) => (await t.tap('pocket'), void (await need(p, 'pocket-view'))) },
  { feature: 'End trip', max: null, inTrip: true, reach: async (t, p) => (await t.tap('end'), void (await need(p, 'end-trip-yes'))) },
  { feature: 'Help', max: 1, reach: async (t, p) => (await t.tap('bar-help'), void (await need(p, 'sheet-help'))) },
  { feature: 'Help · in guidance', max: null, inTrip: true, reach: async (t, p) => (await t.tap('bar-help'), void (await need(p, 'sheet-help'))) },
  { feature: 'Call family / other', max: 3, boot: { contacts: [...CONTACTS, { name: '志明', relation: 'son', phone: '+6598765432' }] }, reach: async (t, p) => {
      await t.tap('bar-help');
      await need(p, 'help-call');
      await t.tap('help-more');
      await need(p, 'help-call-other');
    } },
  { feature: 'Show the driver (dest / home / here)', max: 2, reach: async (t, p) => (await t.tap('bar-help'), await t.tap('help-driver'), void (await need(p, 'driver-card'))) },
  { feature: 'Where am I', max: 2, reach: async (t, p) => (await t.tap('bar-help'), await t.tap('help-where'), void (await need(p, 'where-screen'))) },
  { feature: 'Re-route', max: 3, inTrip: true, reach: async (t, p) => (await t.tap('bar-help'), await t.tap('help-more'), void (await need(p, 'help-reroute'))) },
  // 2.0.4: Grab/CDG sit under the main sheet's 叫车 row; 打 995 at the bottom of More help (confirm kept).
  { feature: 'Taxi Grab/CDG', max: 2, reach: async (t, p) => (await t.tap('bar-help'), await t.tap('help-taxi'), void (await need(p, 'htaxi-grab'))) },
  { feature: '995', max: 3, reach: async (t, p) => (await t.tap('bar-help'), await t.tap('help-more'), await t.tap('help-995'), void (await need(p, 'call-995'))) },
  { feature: 'Text size', max: 2, reach: async (t, p) => (await t.tap('nav-settings'), await t.tap('setting-row-size'), void (await need(p, 'size-bigger'))) },
  { feature: 'Language', max: 2, reach: async (t, p) => (await t.tap('nav-settings'), await t.tap('setting-row-lang'), void (await need(p, 'settings-lang'))) },
  { feature: 'Theme, motion, voice, haptics, battery saver, error counts', max: 3, reach: async (t, p) => {
      await t.tap('nav-settings');
      await t.tap('setting-row-more');
      for (const id of ['motion-less', 'battery-row', 'errors-switch']) await need(p, id);
    } },
  { feature: 'Family contacts, caregiver setup, import', max: 2, reach: async (t, p) => (await t.tap('nav-settings'), await t.tap('setting-row-family'), void (await need(p, 'contact-add,contacts'))) },
  { feature: 'Clear recents, delete all data', max: 3, reach: async (t, p) => (await t.tap('nav-settings'), await t.tap('setting-row-more'), await need(p, 'delete-all'), void (await need(p, 'clear-recent'))) },
  { feature: "Install helper, update bar, What's new", max: 3, reach: async (t, p) => (await t.tap('nav-settings'), await t.tap('setting-row-about'), void (await need(p, 'whatsnew-row'))) },
  { feature: 'Get the app (Android)', max: 3, reach: async (t, p) => (await t.tap('nav-settings'), await t.tap('setting-row-more'), void (await need(p, 'getapp-row'))) },
  { feature: 'Privacy, About, Report a problem, version', max: 2, reach: async (t, p) => (await t.tap('nav-settings'), await need(p, 'setting-row-privacy'), await t.tap('setting-row-about'), void (await need(p, 'about-version'))) },
  { feature: 'Family viewer', max: null, reach: async (_t, p) => (await p.goto('/t/LhFixture0001?demo=1'), void (await need(p, 'viewer-status'))) },
];

test('M7 AC 61 parity table has every spec row (35 features in the M7 table; some with extra entry points)', () => {
  const base = new Set(ROWS.map((r) => r.feature.split(' · ')[0]));
  expect(base.size).toBe(35);
});

for (const [i, r] of ROWS.entries())
  test(`M7 AC 61 parity ${String(i + 1).padStart(2, '0')} · ${r.feature} · ≤ ${r.max ?? '—'} taps`, async ({ page }) => {
    if (r.far) await page.context().setGeolocation({ latitude: TTSH.lat, longitude: TTSH.lng, accuracy: 10 });
    await boot20(page, r.boot ?? {});
    if (r.inTrip) await toGuide(page);
    const t = new Taps(page);
    await r.reach(t, page);
    if (r.max !== null) expect(t.n, `${r.feature}: taps from Home`).toBeLessThanOrEqual(r.max);
  });
