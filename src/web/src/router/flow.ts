/**
 * 2.0 "Calm and big" flow table (STYLE-GUIDE v2.0 §4 frames + M7 AC 59/60/61, director-log "2.0 frames approved").
 * Pure data + tiny helpers: which frame is a screen (a path) or a sheet (a history entry over the screen), where
 * Back goes from each frame, and the new home of every 1.x H4 (single-trip overview) entry point.
 *
 * The router (`router.ts`) already makes every screen and sheet one history entry, so most Back targets are
 * simply "pop": this table documents them, and the tests walk them. The exceptions are spelled out:
 *  - Search · voice confirm: Back → where search was opened (H1 from the voice hero), never the previous
 *    candidate (Director ruling 2026-11-27, = STYLE-GUIDE H2-voice; supersedes M7 AC 59's confirm(i−1));
 *  - `end-trip`: guidance (H5/H6/H6b/H11) Back opens the End-trip sheet via the D8 guard, never ends a trip;
 *  - `home`: Arrival (H12) Back replaces the stack with Home;
 *  - `leave`: roots (H1, F1-lang) leave the app.
 */
import type { RouteName } from './routes';

/** Frame ids as in STYLE-GUIDE v2.0 §4 (sheets included). */
export type Frame =
  | 'F1-lang' | 'F1-size' | 'F1-name' | 'F1-home'
  | 'H1' | 'H2-listen' | 'H2-voice' | 'H2-list'
  | 'H3' | 'H3a' | 'H3b' | 'H3-more' | 'G2' | 'H4j' | 'G6' | 'trip-detail'
  | 'H5' | 'M' | 'G-all' | 'end-trip' | 'H12' | 'P1'
  | 'H9' | 'H9m' | '995' | 'H10w' | 'H10'
  | 'S' | 'S-sub' | 'L1' | 'L2' | 'L3' | 'place-menu';

export type BackTarget =
  /** Pop one history entry: the screen/sheet underneath (or the caller that opened it). */
  | { to: 'pop' }
  /** D8: open the End-trip sheet ("继续行程" primary); Back again keeps the trip. */
  | { to: 'end-trip' }
  /** Replace the whole stack with Home (H12). */
  | { to: 'home' }
  /** Root: leaves the app. */
  | { to: 'leave' };

export interface FrameSpec {
  kind: 'screen' | 'sheet';
  /** Screens: the route; sheets: the router sheet name. */
  route?: RouteName;
  sheet?: string;
  /** Where Back lands (for docs/tests; `pop` lands on `backTo` when opened the normal way). */
  back: BackTarget;
  backTo?: Frame | 'caller' | 'underneath';
}

const pop = (backTo: FrameSpec['backTo']): Pick<FrameSpec, 'back' | 'backTo'> => ({ back: { to: 'pop' }, backTo });

/** Router sheet names used by the 2.0 frames (1.x names kept where the sheet survives). */
export const SHEETS = {
  map: 'map', // M map view (full screen, a history entry); data: MapSheetData
  allSteps: 'all-steps', // G-all 全程
  endTrip: 'end-trip', // D8
  endFirst: 'end-first', // G6: a trip is running, end it first?
  routesMore: 'routes-more', // H3 更多: 路线选项 / 加一个地方 / 对调
  routePrefs: 'route-prefs', // H3b 怎么走比较好
  share: 'share', // P1
  help: 'help', // H9
  moreHelp: 'more-help', // H9m (replaces H9 in the same entry: router.replaceSheet)
  confirm995: 'confirm-995',
  driver: 'driver', // H10 (data: DriverTab)
  placeMenu: 'place-menu', // H1 long-press (QA-78); data: PlaceTarget
  placeRename: 'place-rename',
  placeRemove: 'place-remove',
  clearRecents: 'clear',
  whatsNew: 'whatsnew', // L3 What's new 2.0
} as const;

export const FRAMES: Record<Frame, FrameSpec> = {
  'F1-lang': { kind: 'screen', route: 'welcome', back: { to: 'leave' } },
  'F1-size': { kind: 'screen', route: 'welcome_step', ...pop('F1-lang') },
  'F1-name': { kind: 'screen', route: 'welcome_step', ...pop('F1-size') },
  'F1-home': { kind: 'screen', route: 'welcome_step', ...pop('F1-name') },
  H1: { kind: 'screen', route: 'home', back: { to: 'leave' } },
  'H2-listen': { kind: 'screen', route: 'search', ...pop('caller') },
  'H2-voice': { kind: 'screen', route: 'search', ...pop('caller') },
  'H2-list': { kind: 'screen', route: 'search', ...pop('caller') },
  H3: { kind: 'screen', route: 'routes', ...pop('caller') },
  H3a: { kind: 'screen', route: 'routes_other', ...pop('H3') },
  H3b: { kind: 'sheet', sheet: SHEETS.routePrefs, ...pop('H3') },
  'H3-more': { kind: 'sheet', sheet: SHEETS.routesMore, ...pop('H3') },
  G2: { kind: 'screen', route: 'journey', ...pop('H3') },
  H4j: { kind: 'screen', route: 'trip', ...pop('caller') },
  G6: { kind: 'sheet', sheet: SHEETS.endFirst, ...pop('underneath') },
  'trip-detail': { kind: 'screen', route: 'trip', ...pop('caller') },
  H5: { kind: 'screen', route: 'guide', back: { to: 'end-trip' } },
  M: { kind: 'sheet', sheet: SHEETS.map, ...pop('underneath') },
  'G-all': { kind: 'sheet', sheet: SHEETS.allSteps, ...pop('H5') },
  'end-trip': { kind: 'sheet', sheet: SHEETS.endTrip, ...pop('H5') },
  H12: { kind: 'screen', route: 'guide', back: { to: 'home' } },
  P1: { kind: 'sheet', sheet: SHEETS.share, ...pop('underneath') },
  H9: { kind: 'sheet', sheet: SHEETS.help, ...pop('underneath') },
  H9m: { kind: 'sheet', sheet: SHEETS.moreHelp, ...pop('underneath') },
  '995': { kind: 'sheet', sheet: SHEETS.confirm995, ...pop('underneath') },
  H10w: { kind: 'screen', route: 'where', ...pop('caller') },
  H10: { kind: 'sheet', sheet: SHEETS.driver, ...pop('underneath') },
  S: { kind: 'screen', route: 'settings', ...pop('H1') },
  'S-sub': { kind: 'screen', route: 'settings_sub', ...pop('S') },
  L1: { kind: 'screen', route: 'privacy', ...pop('caller') },
  L2: { kind: 'screen', route: 'about', ...pop('S') },
  L3: { kind: 'sheet', sheet: SHEETS.whatsNew, ...pop('H1') },
  'place-menu': { kind: 'sheet', sheet: SHEETS.placeMenu, ...pop('H1') },
};

/** Search modes (1.x query params kept: `mode=home|add|place`, `field=from`). */
export type SearchMode = 'to' | 'from' | 'home' | 'add' | 'place';

export type FirstRunStep = 'lang' | 'size' | 'name' | 'home';
export const FIRST_RUN: readonly FirstRunStep[] = ['lang', 'size', 'name', 'home'];

/** Path builders: the only place the 2.0 URLs are spelled. */
export const paths = {
  home: () => '/',
  firstRun: (step: FirstRunStep) => (step === 'lang' ? '/welcome' : `/welcome/${step}`),
  /**
   * H2. `voice` opens straight into listening (the Home voice hero); `replace` = the index of the saved place
   * whose address is being changed (place menu 换地址), `home` mode replaces Home.
   */
  search: (o: { mode?: SearchMode; voice?: boolean; replace?: number } = {}) => {
    const q = new URLSearchParams();
    if (o.mode === 'from') q.set('field', 'from');
    else if (o.mode && o.mode !== 'to') q.set('mode', o.mode);
    if (o.voice) q.set('voice', '1');
    if (o.replace !== undefined) q.set('replace', String(o.replace));
    const s = q.toString();
    return s ? `/search?${s}` : '/search';
  },
  routes: () => '/routes',
  otherWays: () => '/routes/other',
  /** Trip detail (看全程; AC 31) for a single route, H4j for a journey. */
  tripDetail: (journey = false) => (journey ? '/trip?j=1' : '/trip'),
  journey: () => '/journey',
  guide: () => '/guide',
  where: () => '/where',
  settings: (sub?: 'me' | 'places' | 'family' | 'size' | 'lang' | 'colour' | 'sound' | 'route' | 'more') => (sub ? `/settings/${sub}` : '/settings'),
  privacy: () => '/privacy',
  about: () => '/about',
} as const;

/** Next / previous first-run page (F1: 4 pages; Skip → Home with defaults). */
export function firstRunNext(step: FirstRunStep): FirstRunStep | null {
  const i = FIRST_RUN.indexOf(step);
  return i >= 0 && i < FIRST_RUN.length - 1 ? FIRST_RUN[i + 1]! : null;
}
export function firstRunStepOf(route: { name: RouteName; params: Record<string, string> }): FirstRunStep | null {
  if (route.name === 'welcome') return 'lang';
  if (route.name === 'welcome_step') return (FIRST_RUN as readonly string[]).includes(route.params.step ?? '') ? (route.params.step as FirstRunStep) : null;
  return null;
}
/** "第 {n} 步，共 4 步". */
export const firstRunPosition = (step: FirstRunStep) => ({ n: FIRST_RUN.indexOf(step) + 1, of: FIRST_RUN.length });

/** Data of the M map sheet: follow-me in guidance, north-up overview from H3, centred on her from H10w. */
export interface MapSheetData {
  from: 'guide' | 'routes' | 'where';
}

export type DriverTab = 'dest' | 'home' | 'here';
/** H9 → H10: on a trip the 去目的地 tab, else 我的家 (STYLE-GUIDE H9 item 2); from H10w the 我在哪 tab. */
export const driverTabFor = (o: { onTrip: boolean; fromWhere?: boolean }): DriverTab => (o.fromWhere ? 'here' : o.onTrip ? 'dest' : 'home');

/**
 * Where each 1.x H4 (single-trip overview) entry point lives in 2.0 (director condition: every one keeps a home).
 * `open` says how the control reaches it: a sheet over the frame, or a path.
 */
export const H4_HOMES = {
  /** 出发前告诉家人 / Tell family first: H3 quiet row → P1 (share starts with the trip, 1.x AC 8 deviation kept). */
  shareBeforeStart: { frame: 'H3', control: 'routes-share-before', open: { sheet: SHEETS.share } },
  /** 给司机看地址: Help (every screen's 帮忙) → H10; also H3 "none" state and H11 failed note. */
  showDriver: { frame: 'H9', control: 'help-driver', open: { sheet: SHEETS.driver } },
  /** Full-route map: H3 看地图 → M (overview, north-up); in guidance 看地图 → M (follow-me). */
  fullRouteMap: { frame: 'H3', control: 'routes-map', open: { sheet: SHEETS.map, data: { from: 'routes' } satisfies MapSheetData } },
  /** All steps list: H5 step number → G-all; also H9m 看全程 on a trip. */
  allSteps: { frame: 'H5', control: 'step-number', open: { sheet: SHEETS.allSteps } },
  /** Fare, bus facts, live first bus: on the H3 card; the long form stays at /trip (看全程, AC 31, deep link AC 60). */
  tripFacts: { frame: 'H3', control: 'routes-detail', open: { path: '/trip' } },
} as const;

/** 就走这条: a running (not arrived) trip asks G6 first; else guidance starts at once (no H4 for one route). */
export function goThisWayTarget(trip: { phase?: string } | null | undefined): 'guide' | 'end-first' {
  return trip && (trip.phase ?? 'guiding') !== 'arrived' ? 'end-first' : 'guide';
}

/** Help (帮忙) placement: top bar of every screen; in guidance top-left where Back lives elsewhere (AC 35). */
export const helpPlacement = (route: RouteName): 'bar-left' | 'bar-right' | 'none' =>
  route === 'guide' ? 'bar-left' : route === 'viewer' || route === 'setup' || route === 'welcome' || route === 'welcome_step' ? 'none' : 'bar-right';
