/** 2.0 flow & routing (M7 AC 59/60/61, STYLE-GUIDE v2.0 §4 Back targets, director "every H4 entry point keeps a home"). */
import { beforeEach, describe, expect, it } from 'vitest';
import { deepLinkParent, matchRoute, ROOTS } from '../src/router/routes';
import { createRouter, type Router } from '../src/router/router';
import { driverTabFor, FIRST_RUN, firstRunNext, firstRunPosition, firstRunStepOf, FRAMES, goThisWayTarget, H4_HOMES, helpPlacement, paths, SHEETS, type Frame } from '../src/router/flow';
import { resetLog } from '../src/log';

const popped = () => new Promise<void>((r) => window.addEventListener('popstate', () => setTimeout(r, 0), { once: true }));

describe('2.0 route table (AC 60)', () => {
  it('matches the new screens and keeps every 1.x deep link', () => {
    expect(matchRoute('/routes/other').name).toBe('routes_other');
    expect(matchRoute('/where').name).toBe('where');
    expect(matchRoute('/settings/size')).toMatchObject({ name: 'settings_sub', params: { sub: 'size' } });
    expect(matchRoute('/settings/nope').name).toBe('not_found');
    expect(matchRoute('/welcome/name')).toMatchObject({ name: 'welcome_step', params: { step: 'name' } });
    expect(matchRoute('/welcome/lang').name).toBe('not_found');
    for (const p of ['/', '/search', '/routes', '/trip', '/guide', '/settings', '/about', '/privacy', '/welcome', '/family', '/family/edit', '/setup', '/setup/start', '/places', '/battery'])
      expect(matchRoute(p).name, p).not.toBe('not_found');
    expect(matchRoute('/t/aB3dE5fG7hJ9').name).toBe('viewer');
  });

  it('every frame has a Back rule; roots leave; guidance asks End-trip; arrival goes Home', () => {
    for (const [f, spec] of Object.entries(FRAMES)) {
      expect(spec.back, f).toBeDefined();
      expect(spec.route ?? spec.sheet, f).toBeTruthy();
    }
    expect(FRAMES.H1.back).toEqual({ to: 'leave' });
    expect(FRAMES['F1-lang'].back).toEqual({ to: 'leave' });
    expect(FRAMES.H5.back).toEqual({ to: 'end-trip' });
    expect(FRAMES.H12.back).toEqual({ to: 'home' });
    // Director ruling: Back on voice confirm leaves Search (H1 from the voice hero), never confirm(i−1).
    expect(FRAMES['H2-voice']).toMatchObject({ back: { to: 'pop' }, backTo: 'caller' });
    const pops: [Frame, string][] = [['H3a', 'H3'], ['F1-size', 'F1-lang'], ['F1-name', 'F1-size'], ['F1-home', 'F1-name'], ['S-sub', 'S'], ['G-all', 'H5'], ['L2', 'S']];
    for (const [f, to] of pops) expect(FRAMES[f], f).toMatchObject({ back: { to: 'pop' }, backTo: to });
    // Sheets are history entries over the frame underneath.
    expect(FRAMES.M).toMatchObject({ kind: 'sheet', sheet: 'map' });
    expect(FRAMES.H9.kind).toBe('sheet');
    expect(ROOTS.has('welcome_step')).toBe(false);
  });

  it('path builders spell the 2.0 URLs (and keep the 1.x search params)', () => {
    expect(paths.search()).toBe('/search');
    expect(paths.search({ voice: true })).toBe('/search?voice=1');
    expect(paths.search({ mode: 'from' })).toBe('/search?field=from');
    expect(paths.search({ mode: 'place', replace: 2 })).toBe('/search?mode=place&replace=2');
    expect(paths.otherWays()).toBe('/routes/other');
    expect(paths.settings('more')).toBe('/settings/more');
    expect(paths.firstRun('lang')).toBe('/welcome');
    expect(paths.firstRun('home')).toBe('/welcome/home');
    for (const p of [paths.otherWays(), paths.where(), paths.settings('me'), paths.firstRun('size'), paths.tripDetail(true)]) expect(matchRoute(p).name, p).not.toBe('not_found');
  });

  it('first run is 4 pages, in order, with "第 n 步，共 4 步"', () => {
    expect(FIRST_RUN).toEqual(['lang', 'size', 'name', 'home']);
    expect(firstRunNext('lang')).toBe('size');
    expect(firstRunNext('home')).toBeNull();
    expect(firstRunPosition('name')).toEqual({ n: 3, of: 4 });
    expect(firstRunStepOf(matchRoute('/welcome'))).toBe('lang');
    expect(firstRunStepOf(matchRoute('/welcome/home'))).toBe('home');
    expect(firstRunStepOf(matchRoute('/'))).toBeNull();
  });

  it('every 1.x H4 entry point keeps a home (director condition)', () => {
    expect(Object.keys(H4_HOMES).sort()).toEqual(['allSteps', 'fullRouteMap', 'shareBeforeStart', 'showDriver', 'tripFacts']);
    expect(H4_HOMES.shareBeforeStart.open).toEqual({ sheet: SHEETS.share });
    expect(H4_HOMES.fullRouteMap.open).toEqual({ sheet: 'map', data: { from: 'routes' } });
    expect(H4_HOMES.allSteps.open).toEqual({ sheet: 'all-steps' });
    expect(H4_HOMES.showDriver.open).toEqual({ sheet: 'driver' });
    expect(matchRoute(H4_HOMES.tripFacts.open.path).name).toBe('trip');
  });

  it('就走这条 starts guidance unless a trip runs (G6); driver tab; Help placement', () => {
    expect(goThisWayTarget(null)).toBe('guide');
    expect(goThisWayTarget({ phase: 'arrived' })).toBe('guide');
    expect(goThisWayTarget({})).toBe('end-first');
    expect(goThisWayTarget({ phase: 'guiding' })).toBe('end-first');
    expect(driverTabFor({ onTrip: true })).toBe('dest');
    expect(driverTabFor({ onTrip: false })).toBe('home');
    expect(driverTabFor({ onTrip: true, fromWhere: true })).toBe('here');
    expect(helpPlacement('guide')).toBe('bar-left');
    expect(helpPlacement('routes')).toBe('bar-right');
    expect(helpPlacement('welcome_step')).toBe('none');
  });

  it('deepLinkParent: H3a → H3, Settings subpage → S, F1 pages → F1-lang', () => {
    expect(deepLinkParent(matchRoute('/routes/other'))).toBe('/routes');
    expect(deepLinkParent(matchRoute('/settings/lang'))).toBe('/settings');
    expect(deepLinkParent(matchRoute('/welcome/size'))).toBe('/welcome');
    expect(deepLinkParent(matchRoute('/routes'))).toBeNull();
  });
});

describe('2.0 router seeding and backBy (AC 59)', () => {
  let r: Router;
  beforeEach(() => {
    resetLog();
    r?.dispose();
    history.replaceState(null, '', '/');
  });

  it('a reload on /routes/other seeds Home and H3 under it', async () => {
    history.replaceState(null, '', '/routes/other');
    r = createRouter();
    expect(r.route.value.name).toBe('routes_other');
    expect(r.depth.value).toBe(2);
    r.back();
    await popped();
    expect(r.route.value.name).toBe('routes');
    r.back();
    await popped();
    expect(r.route.value.name).toBe('home');
  });

  it('a reload on /welcome/size seeds F1-lang (a root), not Home', async () => {
    history.replaceState(null, '', '/welcome/size');
    r = createRouter();
    expect(r.depth.value).toBe(1);
    r.back();
    await popped();
    expect(r.route.value.name).toBe('welcome');
    expect(r.depth.value).toBe(0);
  });

  it('backBy(n, then) pops n entries in one step, then runs `then` on the landing screen', async () => {
    r = createRouter();
    r.navigate('/search');
    r.openSheet('search-step', { cursor: 1 });
    r.openSheet('search-step', { cursor: 2 });
    expect(r.depth.value).toBe(3);
    const landed = new Promise<string>((res) => r.backBy(3, () => res(r.route.value.name)));
    expect(await landed).toBe('home');
    expect(r.depth.value).toBe(0);
    let ran = false;
    r.backBy(0, () => (ran = true));
    expect(ran).toBe(true);
  });
});
