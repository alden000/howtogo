/**
 * QA 2.0.2 acceptance (independent of the Developer's e2e/mapopen-202 + mic-202, which run on the gallery build with
 * the demo platform). Here: the RELEASE build, the real web platform, the real user path, hermetic stubs.
 *  - Basemap (as shipped in 2.0.2 = rc.4; updated for the 2.0.3 gate): OneMap Default_HD / Night_HD at tileSize 128,
 *    camera zoom capped at 17.32 (OneMap z19 at up to 1.25x), tile levels never past z19 (no z20); `?tiles=144` is
 *    ignored even when /api/health says fixtureMode (the preview Worker).
 *  - Maps open at their target camera: tile requests are logged from the tap on 看地图; a walk-step map must never
 *    ask for z12–z14 (the old zoom-12 placeholder), the overview never below its fitted level.
 *  - North-up: bearing and pitch stay 0 while the compass turns; the drawn cone polygon points along the heading.
 *  - Mic: Home's voice hero calls SpeechRecognition.start() inside the tap (user activation live, still on "/",
 *    i.e. before any navigation), exactly once; a blocked mic opens the how-to-allow sheet with no start().
 *
 * Privacy (owner rules): no personal email, no owner domains/URLs/IPs/hostnames anywhere in here. OneMap requests
 * are answered locally (204) by boot20; nothing leaves the machine.
 */
import { expect, test, type Page } from '@playwright/test';
import { boot20, need, tid, toGuide, toRoute } from './h20';

type Lvl = { style: string; z: number };
function tileLog(page: Page) {
  const urls = new Set<string>();
  page.on('request', (r) => {
    if (r.url().startsWith('https://www.onemap.gov.sg/maps/tiles/')) urls.add(r.url());
  });
  return {
    urls,
    levels: (): Lvl[] =>
      [...urls].map((u) => {
        const m = /\/maps\/tiles\/(\w+)\/(\d+)\/\d+\/\d+\.png$/.exec(u);
        return { style: m?.[1] ?? '?', z: Number(m?.[2] ?? -1) };
      }),
  };
}
const hist = (l: Lvl[]) => l.reduce<Record<string, number>>((h, x) => ((h[`${x.style}/${x.z}`] = (h[`${x.style}/${x.z}`] ?? 0) + 1), h), {});

/** Reads the live map through the e2e hook on the map container (no coordinates are logged). */
const cam = (page: Page) =>
  page.evaluate(() => {
    const host = document.querySelector('[data-testid=map-view] [data-testid=map], [data-testid=map-view] .maplibregl-map') as (HTMLElement & { __howtogoMap?: any }) | null;
    const h = host?.__howtogoMap ?? (host?.parentElement as any)?.__howtogoMap;
    if (!h?.map) return null;
    const m = h.map;
    const src = m.getSource('onemap') ?? Object.values(m.style?.sourceCaches ?? {})[0];
    return { loaded: !!m.loaded(), moving: !!m.isMoving(), zoom: m.getZoom() as number, bearing: m.getBearing() as number, pitch: m.getPitch() as number, ts: (src?.tileSize ?? null) as number | null, tiles: JSON.stringify(m.isStyleLoaded?.() ? m.getStyle()?.sources ?? {} : {}) };
  });

/** Waits until the map is idle and the tile set stopped growing. */
async function settle(page: Page, log: ReturnType<typeof tileLog>) {
  let last = -1;
  await expect
    .poll(
      async () => {
        const c = await cam(page);
        const n = log.urls.size;
        const ok = !!c && c.loaded && !c.moving && n > 0 && n === last;
        last = n;
        return ok;
      },
      { intervals: [500, 500, 500, 1000], timeout: 25_000, message: 'map idle with a stable tile set' },
    )
    .toBe(true);
  return (await cam(page))!;
}

const TS = 128; // shipped tileSize (src/web/src/map/tiles.ts)
const ZCAP = 17.32; // 19 - log2(512/128) + log2(1.25)
const ZMAX = 19; // OneMap's deepest tile level; never z20

test.describe('2.0.2 basemap: HD at 128, ?tiles= ignored', () => {
  test('Route options → 看地图 with ?tiles=144 and a fixture-mode health: Default_HD at 128, nothing coarser than the fitted level, nothing past z19', async ({ page }) => {
    await boot20(page, { path: '/?tiles=144' });
    // The preview Worker answers fixtureMode: true; 2.0.2-rc.1 honoured ?tiles= there. It must not any more.
    await page.route('**/api/health', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, fixtureMode: true }) }));
    await page.goto('/?tiles=144');
    await toRoute(page);
    const log = tileLog(page);
    await (await need(page, 'routes-map')).click();
    await need(page, 'map-view');
    const c = await settle(page, log);
    const lv = log.levels();
    const fit = Math.round(c.zoom + 2); // MapLibre level for a 128 px source at camera zoom c.zoom (512 px units)
    const note = `overview zoom ${c.zoom.toFixed(2)} (level ${fit}) ${JSON.stringify(hist(lv))}`;
    console.log(`[qa-202] ${note}`);
    expect(c.ts, note).toBe(TS);
    expect(c.tiles).toContain('Default_HD');
    expect(new Set(lv.map((l) => l.style)), note).toEqual(new Set(['Default_HD']));
    expect(lv.filter((l) => l.z < fit), note).toEqual([]);
    expect(lv.filter((l) => l.z > ZMAX), note).toEqual([]);
    expect(c.zoom, note).toBeLessThanOrEqual(ZCAP + 0.005);
    expect(c.bearing).toBe(0);
    expect(c.pitch).toBe(0);
  });

  test('dark theme: Night_HD at 128, nothing past z19', async ({ page }) => {
    await boot20(page, { theme: 'dark', path: '/?tiles=160' });
    await toRoute(page);
    const log = tileLog(page);
    await (await need(page, 'routes-map')).click();
    await need(page, 'map-view');
    const c = await settle(page, log);
    const lv = log.levels();
    expect(c.ts).toBe(TS);
    expect(new Set(lv.map((l) => l.style)), JSON.stringify(hist(lv))).toEqual(new Set(['Night_HD']));
    expect(lv.filter((l) => l.z > ZMAX), JSON.stringify(hist(lv))).toEqual([]);
    expect(c.zoom).toBeLessThanOrEqual(ZCAP + 0.005);
  });
});

test.describe('2.0.2 maps open at their target camera, north-up', () => {
  test('guidance walk step → 看地图: zoom 17 from the first frame, no z12–z14 requests; bearing 0 while the heading turns, cone follows', async ({ page }) => {
    await boot20(page);
    await toGuide(page);
    // 2.0.6: the walk step's mini map fetches its own tiles (z16+) when the step opens. Log 看地图's only, after the
    // mini map is ready and settled; it pauses under 看地图, so anything logged from here is the full map's.
    await page.waitForFunction(() => (window as unknown as { __howtogoLog: string[] }).__howtogoLog.some((l) => l.startsWith('minimap:ready')), undefined, { timeout: 20_000 });
    await page.waitForTimeout(1500);
    const log = tileLog(page);
    await (await need(page, 'show-map')).click();
    await need(page, 'map-view');
    const c = await settle(page, log);
    const lv = log.levels();
    const note = `walk 看地图 zoom ${c.zoom.toFixed(2)} ${JSON.stringify(hist(lv))}`;
    console.log(`[qa-202] ${note}`);
    expect(c.ts).toBe(TS);
    expect(c.zoom, note).toBeCloseTo(17, 3);
    expect(lv.filter((l) => l.z >= 12 && l.z <= 14), note).toEqual([]);
    expect(lv.filter((l) => l.z < ZMAX), note).toEqual([]); // camera 17 at 128 px = level 19
    expect(lv.filter((l) => l.z > ZMAX), note).toEqual([]);
    // The cap: asking for more than 17.32 stays at 17.32 (z19 at 1.25x), never fetches z20.
    const capped = await page.evaluate(() => {
      const host = document.querySelector('[data-testid=map-view] [data-testid=map], [data-testid=map-view] .maplibregl-map') as HTMLElement & { __howtogoMap?: any };
      const h = host.__howtogoMap ?? (host.parentElement as any).__howtogoMap;
      return h.map.getMaxZoom() as number;
    });
    expect(capped, note).toBeCloseTo(ZCAP, 2);
    expect(c.bearing).toBe(0);
    expect(c.pitch).toBe(0);

    // Turn the phone: deviceorientationabsolute alpha a → compass heading (360 − a) mod 360.
    const turnTo = (heading: number) =>
      page.evaluate(async (hd) => {
        const host = document.querySelector('[data-testid=map-view] [data-testid=map], [data-testid=map-view] .maplibregl-map') as HTMLElement & { __howtogoMap?: any };
        const h = host.__howtogoMap ?? (host.parentElement as any).__howtogoMap;
        const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
        let maxBearing = 0, maxPitch = 0;
        for (let i = 0; i < 90; i++) {
          const e = new Event('deviceorientationabsolute');
          Object.assign(e, { absolute: true, alpha: (360 - hd) % 360, beta: 70, gamma: 0 });
          window.dispatchEvent(e);
          await wait(20);
          maxBearing = Math.max(maxBearing, Math.abs(h.map.getBearing()));
          maxPitch = Math.max(maxPitch, Math.abs(h.map.getPitch()));
        }
        await wait(400);
        // The drawn cone: bearing from her dot to the mean of the cone polygon's vertices.
        const feats = (h.map.getSource('puck')?.serialize?.().data?.features ?? []) as { properties: { kind: string }; geometry: any }[];
        const dot = feats.find((f) => f.properties.kind === 'dot')?.geometry.coordinates as [number, number] | undefined;
        const cone = feats.find((f) => f.properties.kind === 'cone')?.geometry.coordinates?.[0] as [number, number][] | undefined;
        let drawn: number | null = null;
        if (dot && cone) {
          const far = cone.filter(([x, y]) => Math.hypot(x - dot[0], y - dot[1]) > 1e-6);
          const mx = far.reduce((s, p) => s + p[0], 0) / far.length - dot[0];
          const my = far.reduce((s, p) => s + p[1], 0) / far.length - dot[1];
          drawn = ((Math.atan2(mx * Math.cos((dot[1] * Math.PI) / 180), my) * 180) / Math.PI + 360) % 360;
        }
        return { maxBearing, maxPitch, bearing: h.map.getBearing() as number, hook: h.cone() as number | null, drawn };
      }, heading);
    const diff = (a: number, b: number) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);
    for (const hd of [270, 90, 180]) {
      const t = await turnTo(hd);
      const msg = `heading ${hd}: ${JSON.stringify(t)}`;
      console.log(`[qa-202] ${msg}`);
      expect(t.maxBearing, msg).toBe(0);
      expect(t.maxPitch, msg).toBe(0);
      expect(t.bearing, msg).toBe(0);
      expect(t.drawn, msg).not.toBeNull();
      expect(diff(t.drawn!, hd), msg).toBeLessThanOrEqual(8);
    }
  });
});

test.describe('2.0.2 mic: recognition starts inside the tap on Home', () => {
  test('voice hero: start() once, with user activation, while still on "/" (no navigation first); then listening → words → confirm', async ({ page }) => {
    await boot20(page);
    await need(page, 'home-voice');
    await page.evaluate(() => {
      const w = window as unknown as Record<string, any>;
      const P = (w.SpeechRecognition ?? w.webkitSpeechRecognition).prototype;
      const orig = P.start;
      w.__qaStarts = [];
      P.start = function (this: unknown) {
        w.__qaStarts.push({ active: (navigator as any).userActivation?.isActive ?? null, path: location.pathname });
        return orig.call(this);
      };
    });
    await tid(page, 'home-voice').click();
    await need(page, 'search-listening');
    const starts = await page.evaluate(() => (window as unknown as { __qaStarts: { active: boolean; path: string }[] }).__qaStarts);
    expect(starts, JSON.stringify(starts)).toHaveLength(1);
    expect(starts[0]!.active).toBe(true);
    expect(starts[0]!.path).toBe('/');
    await page.evaluate(() => {
      const r = (window as any).__sr;
      r.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: '陈笃生', confidence: 0.9 }], { isFinal: true })] });
      r.onend();
    });
    await need(page, 'confirm-title');
    expect(await page.evaluate(() => (window as any).__qaStarts.length)).toBe(1);
  });

  test('mic blocked (Permissions API denied): the tap opens the how-to-allow sheet, start() never called', async ({ page }) => {
    await boot20(page, { stt: 'denied' });
    await (await need(page, 'home-voice')).click();
    await need(page, 'sheet-mic-how');
    expect(await page.evaluate(() => (window as any).__srStarts ?? 0)).toBe(0);
  });
});
