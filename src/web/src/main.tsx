/**
 * Bootstrap. Modes:
 *  - normal: web platform + HTTP API at VITE_API_BASE ("" = same origin);
 *  - `?mock=1` (or VITE_API_MOCK=1): mock API on the shared fixtures, real device location;
 *  - `?demo=1`: mock API + demo platform — location is a simulated GPS stream
 *    (`simulateFixes`) along the chosen itinerary; `&demoMs=<n>` sets ms per fix.
 * The mode sticks for the tab (sessionStorage) so in-app navigation and reloads keep it.
 */
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/app.css';
import './styles/guide.css';
import './styles/m34.css';
import './styles/m5ui1.css'; // M5 UI-1
import './styles/m5.css'; // M5 UI-2
import './styles/ui.css'; // 2.0 shared components (frozen; docs/process/2.0-ui-contract.md)
import './styles/home-search.css'; // 2.0 round A
import './styles/routes-guide.css'; // 2.0 round B
import './styles/help-settings.css'; // 2.0 round C
import { render } from 'preact';
import { effect, untracked } from '@preact/signals';
import { App, preloadFirstView, Search } from './app';
import { createHttpApi } from './api/client';
import { offlineAware, watchOnline } from './api/offline';
import type { Api } from './api/types';
import { ServicesContext, type Services } from './context';
import { log } from './log';
import { createWebPlatform, type FakePlatform, type Platform } from './platform';
import { captureInstallPrompt } from './pwa/install';
import { cacheTripTiles, clearTripTiles, registerServiceWorker } from './pwa/register';
import { isDark } from './map/MapPanel';
import { createRouter } from './router/router';
import { parseRouteLink } from './router/deeplink';
import { checkSampleMode, fetchFixtureMode, sampleMode } from './state/sample';
import { local, session } from './state/storage';
import { parseTileSize, resolveTileSizeOverride, tileSizeSettled } from './map/tiles';
import { runMigrations } from './state/migrations';
import { createSaverState, watchBattery } from './state/battery';
import { helpShare } from './state/helpShare';
import { installChunkReload } from './pwa/chunkReload';
import { setUpdateGuard, updateReady } from './pwa/register';
import { initWhatsNew } from './pwa/whatsnew';
import { createTelemetry, httpTransport, type Screen } from './telemetry/client';
import { APP_VERSION } from './version';
import { preloadViews, whenIdle } from './ui/lazy';
import { installMapPrefetch } from './map/prefetch';
import { installViewportHeight } from './ui/viewport';
import maplibreUrl from 'virtual:maplibre-url';
import { createStore } from './state/store';
import { createTripRuntime } from './trip/runtime';

const DEMO_DEFAULT_MS = 400;
/** Production Worker origin for the Android app (D-11 custom domain, live since the first deploy). */
const NATIVE_API_BASE = 'https://howtogo.wwweeeiii.com';
const DEFAULT_FLAGS = ['guide', 'help'];

/** QA-58: a first visit (no settings saved, or not onboarded yet) — the first run is the first screen. */
function firstVisit(): boolean {
  try {
    const raw = localStorage.getItem('howtogo.settings');
    return !raw || (JSON.parse(raw) as { onboarded?: unknown } | null)?.onboarded !== true;
  } catch {
    return false;
  }
}

async function boot() {
  const first = (location.pathname === '/' || location.pathname === '/welcome') && firstVisit();
  preloadFirstView(location.pathname, first);
  const q = new URLSearchParams(location.search);
  // Caregiver setup: keep the fragment key in memory before the router rewrites the URL (never stored, never sent).
  if (/^\/s\//.test(location.pathname) && /#k=/.test(location.hash)) (globalThis as { __setupKey?: string }).__setupKey = /#k=([A-Za-z0-9_-]+)/.exec(location.hash)![1];
  if (q.get('demo') === '1') session.set('mode.demo', '1');
  if (q.get('demo') === '0') session.remove('mode.demo');
  if (q.get('mock') === '1') session.set('mode.mock', '1');
  // Mock scenarios (M3 AC 39 names): ?scn=bus:here,alerts:disrupted,lifts:none
  for (const kv of (q.get('scn') ?? '').split(',').filter(Boolean)) {
    const [k, v] = kv.split(':');
    if (k && v) session.set(`mock.scn.${k}`, v);
  }
  if (q.get('demoMs')) session.set('mode.demoMs', q.get('demoMs')!);
  // Feature flags per tab: `?ff=live` adds, `?ff=-guide` removes (comma-separated; `?ff=` clears the tab's list).
  // M2 release (AC 1): `guide` and `help` are on by default.
  if (q.has('ff')) session.set('mode.ff', q.get('ff')!);
  // 2.0.2 TEMPORARY: `?tiles=144|160|176|256` compares basemap tile sizes on the preview (tiles.ts). Kept for the
  // tab; honoured only in a dev server or once the preview Worker reports fixtureMode (production ignores it).
  if (q.has('tiles')) {
    if (parseTileSize(q.get('tiles'))) session.set('mode.tiles', q.get('tiles')!);
    else session.remove('mode.tiles');
  }
  const flags = new Set(DEFAULT_FLAGS);
  for (const f of [...String(import.meta.env.VITE_FLAGS ?? '').split(','), ...(session.get('mode.ff') ?? '').split(',')].map((x) => x.trim()).filter(Boolean)) {
    if (f.startsWith('-')) flags.delete(f.slice(1));
    else flags.add(f);
  }
  const demo = session.get('mode.demo') === '1';
  const mock = demo || session.get('mode.mock') === '1' || import.meta.env.VITE_API_MOCK === '1';
  log(`mode:${demo ? 'demo' : mock ? 'mock' : 'live'}`);

  // M6: inside the Android app (Capacitor WebView on https://localhost) the API is the production Worker.
  const nativeApp = !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();
  const apiBase = nativeApp ? (import.meta.env.VITE_NATIVE_API_BASE ?? NATIVE_API_BASE) : (import.meta.env.VITE_API_BASE ?? '');

  let api: Api;
  let start = undefined as undefined | { lat: number; lng: number };
  // QA-58: demo fetches its two chunks in parallel, not one after the other.
  const fakeChunk = demo ? import('./platform/fake') : null;
  if (mock) {
    const m = await import('./api/mock');
    api = m.createMockApi();
    start = m.DEMO_START;
    // 2.0.2 `?tiles=` in demo/mock mode: still ask the (same-origin) Worker's /api/health for fixtureMode; maps
    // wait for the answer (tileSizeSettled). Only fetched when a valid `?tiles=` is set and not in a dev server.
    void resolveTileSizeOverride(session.get('mode.tiles'), import.meta.env.DEV, () => fetchFixtureMode(apiBase));
    // Dev/e2e: `&realshare=1` keeps fixture routes but sends shares + setup to the real Worker
    // (two-browser share test against `wrangler dev`, M4 testability table).
    if (q.get('realshare') === '1') session.set('mode.realshare', '1');
    if (session.get('mode.realshare') === '1') {
      const h = createHttpApi({ base: import.meta.env.VITE_API_BASE ?? '' });
      api = { ...api, shareCreate: h.shareCreate, sharePut: h.sharePut, shareGet: h.shareGet, shareDelete: h.shareDelete, shareLive: h.shareLive, setupCreate: h.setupCreate, setupGet: h.setupGet };
    }
  } else {
    api = createHttpApi({ base: apiBase });
    // D-10: the preview Worker answers from fixtures → show the sample-routes banner. QA-58: the first run shows no
    // banner, so there the check waits for idle instead of joining the requests before the first paint.
    // The same answer decides the `?tiles=` override (maps wait for it, tiles.ts).
    const health = first ? new Promise<boolean>((r) => whenIdle(() => r(checkSampleMode(apiBase)))) : checkSampleMode(apiBase);
    void resolveTileSizeOverride(session.get('mode.tiles'), import.meta.env.DEV, () => health);
  }
  if (q.get('sample') === '1') session.set('mode.sample', '1');
  if (q.get('sample') === '0') session.remove('mode.sample');
  if (session.get('mode.sample') === '1') sampleMode.value = true;
  api = offlineAware(api);
  watchOnline();

  const web = createWebPlatform();
  let platform: Platform = web;
  let fake: FakePlatform | null = null;
  if (nativeApp && !demo) {
    // Lazy chunk (M6 AC 5): the web build never loads the native adapter.
    const { createNativePlatform } = await import('./platform/native');
    platform = await createNativePlatform(web).catch(() => web);
    log(`platform:${platform.kind}`);
  }
  if (demo) {
    // Demo only: the fake platform is its own chunk (M5 AC 3), never loaded in live mode.
    const { createFakePlatform, createDemoPlatform } = await fakeChunk!;
    fake = createFakePlatform({ start: { ...start!, acc: 8, t: Date.now() } });
    platform = createDemoPlatform(web, fake);
  }

  if (mock) {
    if (q.get('m6') !== null) session.set('mode.m6', q.get('m6')!);
    const spec = session.get('mode.m6');
    if (spec) platform = (await import('./platform/m6fake')).createM6Fake(platform, spec);
  }
  // M5 AC 17d: migrate stored data to this build's schema BEFORE anything reads it.
  const mig = runMigrations(local);
  if (mig.ran.length) log(`storage:migrated ${mig.from}->${mig.to}`);
  else if (mig.newer) log('storage:newer');
  const store = createStore();
  // 2.0 L3 (AC 64): What's new 2.0 once after updating (never on a fresh install, never during a trip). Mock/demo QA
  // hooks: `?whatsnew=1` forces the sheet, `?upd=1` shows the update bar (no service worker in tests).
  initWhatsNew({
    seen: store.settings.peek().whatsNewSeen,
    onboarded: !!store.settings.peek().onboarded,
    tripActive: !!store.trip.peek() && store.trip.peek()?.phase !== 'arrived',
    setSeen: (v) => store.updateSettings({ whatsNewSeen: v }),
    force: mock && q.get('whatsnew') === '1',
  });
  if (mock && q.get('upd') === '1') updateReady.value = true;
  // 1.2.2: size the stage to the really visible area (dvh can run under the nav bar in an installed PWA).
  installViewportHeight();
  // 2.0 (Lexend): only 600 is preloaded (AC 2). Start the 400 face at boot too: Lexend is the first font of --font,
  // so once any 400 face is loaded it sets the line box of CJK-only 400 text as well. Loading it at a fixed moment
  // keeps those heights stable (no late shift, deterministic screenshots) instead of whenever Latin 400 text appears.
  void document.fonts?.load('400 1em Lexend', 'a').catch(() => {});
  // M5 AC 18: a failed lazy chunk → one clean reload (trip flushed first), never a loop.
  installChunkReload({ beforeReload: () => store.flushTrip() });
  // M5 AC 8: low-battery mode (Settings row + H5 chip come in the UI round).
  const saverState = createSaverState(store);
  // AC 6: the shared deep link `/#/route?from=lat,lng&to=lat,lng` restores Route options (from is optional = my location).
  const deep = await parseRouteLink(location.hash, api);
  if (deep) {
    store.setPlan({ from: deep.from, to: deep.to, options: [], selected: 0, fetchedAt: 0 });
    history.replaceState(null, '', '/routes');
  }
  // F1: first launch opens the first run (root of the stack) instead of Home; never again after Skip or Done.
  if (!store.settings.peek().onboarded && location.pathname === '/' && !(history.state as { howtogo?: number } | null)?.howtogo) {
    history.replaceState(null, '', '/welcome?p=1');
  }
  const router = createRouter();
  const demoMs = Number(session.get('mode.demoMs')) || DEMO_DEFAULT_MS;
  const demoSim = fake ? import('@howtogo/shared/simulate') : undefined;
  const runtime = createTripRuntime({
    store,
    platform,
    api,
    saver: () => saverState.peek().active,
    onAttach: fake
      ? (trip, resumed) => {
          // QA-63: the GPS simulator is demo-only, so it is a lazy chunk (requested at boot, above).
          void demoSim!.then(({ simulateFixes }) => {
            const fixes = simulateFixes(trip.itinerary, { speedWalk: 3, intervalS: 2, jitterM: 2, waitCapS: 20, seed: 7 });
            const saved = session.get('demo.idx')?.split(':');
            const idx = resumed && saved?.[0] === trip.id ? Number(saved[1]) || 0 : 0;
            fake!.fake.load(fixes, idx);
            fake!.fake.onProgress = (i) => session.set('demo.idx', `${trip.id}:${i}`);
            fake!.fake.play(demoMs);
          });
        }
      : undefined,
  });

  // Reflect settings on <html> (Creative's CSS keys off these attributes).
  effect(() => {
    const s = store.settings.value;
    const root = document.documentElement;
    root.lang = s.lang === 'en' ? 'en-SG' : 'zh-CN';
    root.dataset.textSize = s.textSize;
    root.dataset.theme = s.theme;
  });
  // Reduce motion (§2): the OS setting, or the H13 override.
  const rmQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  const applyMotion = () => {
    const m = store.settings.peek().motion;
    document.documentElement.classList.toggle('rm', m === 'on' || (m === 'auto' && !!rmQuery?.matches));
  };
  effect(() => {
    void store.settings.value.motion;
    applyMotion();
  });
  rmQuery?.addEventListener?.('change', applyMotion);
  effect(() => {
    const tr = store.trip.value;
    log(`trip:${tr ? (tr.guidance.status === 'arrived' ? 'arrived' : 'active') : 'none'}`);
  });
  // Offline active trip: ask the SW to keep the route corridor's tiles (camera z14–16) while the trip lasts.
  let tilesFor = '';
  effect(() => {
    const tr = store.trip.value;
    const key = tr ? `${tr.id}:${tr.reroutes}` : '';
    if (key === tilesFor) return;
    tilesFor = key;
    if (!tr) return clearTripTiles();
    const pts = tr.guidance.steps.flatMap((st) => st.geometry).filter((_, i) => i % 3 === 0);
    // QA-58: the tile helpers are a lazy chunk (only needed once a trip exists), keeping Home JS under budget.
    // 2.0.2: the tile levels follow the basemap tileSize (z15–17 at 256 px, z16–18 at 160 px).
    void Promise.all([import('./map/onemap'), tileSizeSettled()]).then(([{ corridorTiles, corridorTileZooms, styleForTheme }]) => {
      if (tilesFor === key) cacheTripTiles(corridorTiles(pts, corridorTileZooms(), styleForTheme(isDark(store.settings.peek().theme))));
    });
  });
  const flush = () => store.flushTrip();
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());

  // M6 AC 24: System Back follows the in-app stack; at depth 0 the system owns Back (leave the app, predictive back).
  const device = platform.device;
  if (device) {
    device.onBack(() => history.back());
    effect(() => device.setBackDepth(router.depth.value));
  }
  // M6 AC 13 / OQ7: the trip notification's Stop opens the app on the End-trip confirm, never ends at once.
  platform.trip?.onStopRequested(() => {
    if (!store.trip.peek()) return;
    if (router.route.value.name !== 'guide') router.enterGuide();
    router.openSheet('end-trip');
  });

  // M6 (6h): device report, daily update check (D1). Mock QA hook `?m6=…` fakes the native app (platform/m6fake.ts).
  if (platform.capabilities.native) void import('./m6/core').then((m) => m.initNative(platform, nativeApp ? apiBase : location.origin));
  const services: Services = { store, router, api, platform, runtime, mode: { demo, mock }, flags };
  render(
    <ServicesContext.Provider value={services}>
      <App />
    </ServicesContext.Provider>,
    document.getElementById('app')!,
  );
  // M5 integration: H2 is out of the Home entry (AC 3) but is the next screen almost every time: fetch it now.
  // QA-58: on the first run it is several screens away: the 3 s idle preloadViews() below fetches it instead.
  // QA-90: only from Home, and after the first paint (it must not compete with the first screen's own chunks).
  if (!first && router.route.value.name === 'home') requestAnimationFrame(() => setTimeout(() => void Search.preload().catch(() => {}), 0));

  // Resume an unfinished trip after a reload / relaunch (OQ5): straight into H5, or the G4 stale sheet on H1.
  void runtime.resume().then((resumed) => {
    const onGuide = router.route.value.name === 'guide';
    if (resumed && !onGuide) router.enterGuide();
    else if (!resumed && onGuide && !store.trip.peek()) router.reset('/'); // QA-26: dropped (> 24 h) or no trip → H1
    else if (runtime.ui.peek().stale) {
      if (!onGuide) return router.openSheet('stale-trip');
      addEventListener('popstate', () => setTimeout(() => router.openSheet('stale-trip')), { once: true });
      router.reset('/');
    }
  });

  // M5 AC 8: watch the battery; re-apply the power policy when low-battery mode flips.
  void watchBattery(platform, store, () => runtime.syncPower());
  // M5 AC 17: no update bar and no reload while a trip or a share is active.
  effect(() => {
    const tr = store.trip.value;
    const tripActive = !!tr && tr.phase !== 'arrived' && tr.guidance.status !== 'arrived';
    setUpdateGuard(tripActive || !!tr?.share || !!helpShare.current.value);
  });
  // M5 §I: anonymous error counts (live mode only; Settings switch `errorCounts`, UI round). Never on /t/:id.
  if (q.get('telemetry') === '1') session.set('telemetry.force', '1');
  const automation = (navigator as Navigator & { webdriver?: boolean }).webdriver === true && session.get('telemetry.force') !== '1';
  const telemetry = createTelemetry({
    kv: local,
    version: APP_VERSION,
    enabled: () => import.meta.env.PROD && !mock && !automation && store.settings.peek().errorCounts !== false,
    screen: () => untracked(() => router.route.value.name as Screen),
    ...httpTransport(apiBase),
  });
  telemetry.install();
  // M5 UI-1 (6f.7 L7, AC 40): switching error counts off drops the queued counts at once (flush() while
  // disabled removes them and logs `telemetry:dropped`).
  effect(() => {
    if (store.settings.value.errorCounts === false) void untracked(() => telemetry.flush());
  });
  // M5 AC 3/5: warm the lazy screen chunks once the first screen is up and the main thread is idle.
  setTimeout(() => whenIdle(() => void preloadViews()), 3000);
  // QA-56 (AC 6): prefetch the MapLibre chunk after 3 s idle on Home/Search/Route options (not on Save-Data or saver).
  installMapPrefetch({ url: maplibreUrl, route: router.route, saver: () => saverState.peek().active, idle: (fn) => whenIdle(fn) });
  captureInstallPrompt();
  // M6 AC 4: no service worker inside the app (assets are local; updates come with a new APK).
  if (import.meta.env.PROD && !nativeApp && session.get('sw.disabled') !== '1') void registerServiceWorker();
  (window as unknown as { __howtogo?: Services }).__howtogo = services;
  // Test hook, mock/demo only: load every lazy chunk now — what the service worker's precache gives the app,
  // for e2e runs that block service workers and then go offline.
  if (mock) (window as unknown as { __howtogoPreload?: () => Promise<unknown> }).__howtogoPreload = preloadViews;
}

// M6 6h.6 C2: public/wvcheck.js found a WebView older than Chrome 100 and shows its own screen; the app never loads.
if (!(window as unknown as { __howtogoWvOld?: boolean }).__howtogoWvOld) void boot();
