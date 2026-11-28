/**
 * QA 2.0.1 map view (看地图): the owner's screenshot showed a header reading only "去" and no route line / position.
 * Through the real user path (Home → typed search → Route options / guidance), release build, hermetic stubs.
 * Checks: header "去 {destination}", the route source has features (walk + transit), one destination mark, her puck dot.
 * Reads the live map through the e2e hook on the map container (`__howtogoMap`, no coordinates logged).
 *
 * Privacy (owner rules): no personal email, no owner domains/URLs/IPs/hostnames anywhere in here.
 */
import { expect, test, type Page } from '@playwright/test';
import { boot20, need, tid, toGuide, toRoute } from './h20';

async function drawn(page: Page) {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const host = document.querySelector('[data-testid=map-view] [data-testid=map], [data-testid=map-view] .maplibregl-map') as (HTMLElement & { __howtogoMap?: any }) | null;
          const hook = host?.__howtogoMap ?? (host?.parentElement as any)?.__howtogoMap;
          if (!hook?.map?.loaded?.()) return null;
          const data = (id: string) => (hook.map.getSource(id)?.serialize?.().data ?? { features: [] }) as { features: { properties: Record<string, unknown> }[] };
          const route = data('route').features;
          return {
            route: route.length,
            walk: route.filter((f) => f.properties.mode === 'walk').length,
            transit: route.filter((f) => f.properties.mode !== 'walk').length,
            dest: data('marks').features.filter((f) => f.properties.kind === 'dest').length,
            puck: data('puck').features.filter((f) => f.properties.kind === 'dot').length,
          };
        }),
      { timeout: 15_000, message: 'map view drew route + destination + puck' },
    )
    .toMatchObject({ dest: 1, puck: 1 });
  return page.evaluate(() => {
    const host = document.querySelector('[data-testid=map-view] [data-testid=map], [data-testid=map-view] .maplibregl-map') as HTMLElement & { __howtogoMap?: any };
    const hook = host.__howtogoMap ?? (host.parentElement as any).__howtogoMap;
    const route = (hook.map.getSource('route')?.serialize?.().data ?? { features: [] }).features as { properties: Record<string, unknown> }[];
    return { route: route.length, walk: route.filter((f) => f.properties.mode === 'walk').length, transit: route.filter((f) => f.properties.mode !== 'walk').length };
  });
}

test.describe('2.0.1 看地图 (map view)', () => {
  test('Route options → 看地图: header "去 陈笃生医院" (never a bare "去"), route layer has features, puck + destination mark', async ({ page }) => {
    await boot20(page);
    await toRoute(page);
    await (await need(page, 'routes-map')).click();
    await need(page, 'map-view');
    await expect(tid(page, 'map-dest')).toHaveText('去 陈笃生医院');
    const d = await drawn(page);
    expect(d.route, JSON.stringify(d)).toBeGreaterThan(0);
    expect(d.walk, JSON.stringify(d)).toBeGreaterThan(0);
    expect(d.transit, JSON.stringify(d)).toBeGreaterThan(0);
    await need(page, 'map-credit');
  });

  test('guidance → 看地图: header names the destination, route + puck + destination mark drawn', async ({ page }) => {
    await boot20(page);
    await toGuide(page);
    await (await need(page, 'show-map')).click();
    await need(page, 'map-view');
    await expect(tid(page, 'map-dest').first()).toContainText('去 陈笃生医院');
    const d = await drawn(page);
    expect(d.route, JSON.stringify(d)).toBeGreaterThan(0);
  });
});
