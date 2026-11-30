/** Route table and pure matching. Path routing; Cloudflare Pages serves index.html for unknown paths (public/_redirects). */
export type RouteName =
  | 'home'
  | 'search'
  | 'routes'
  /** 2.0 H3a Other ways (看看别的路). */
  | 'routes_other'
  | 'trip'
  | 'journey'
  | 'guide'
  | 'share_start'
  | 'viewer'
  | 'help'
  /** 2.0 H10w Where am I (was the driver card's "here" tab). */
  | 'where'
  | 'settings'
  /** 2.0 Settings subpages: params.sub = me | places | family | size | lang | colour | sound | route | more. */
  | 'settings_sub'
  | 'about'
  | 'privacy'
  | 'lab_taxi'
  | 'welcome'
  /** 2.0 F1 first run pages 2–4: params.step = size | name | home (page 1 = /welcome). */
  | 'welcome_step'
  | 'family'
  | 'family_edit'
  | 'setup_start'
  | 'setup'
  | 'setup_import'
  | 'places'
  | 'battery'
  // ── 2.0 round A (Home + Search) route names: add below, keep this line ──

  // ── 2.0 round B (Routes + Guidance) route names: add below, keep this line ──

  // ── 2.0 round C (Help, Driver, Viewer, Settings, other) route names: add below, keep this line ──

  // ── end of 2.0 round blocks (route names) ──
  | 'not_found';

export interface RouteMatch {
  name: RouteName;
  path: string;
  params: Record<string, string>;
  query: URLSearchParams;
}

const TABLE: { name: RouteName; re: RegExp; keys: string[] }[] = [
  { name: 'home', re: /^\/$/, keys: [] },
  { name: 'search', re: /^\/search\/?$/, keys: [] },
  { name: 'routes', re: /^\/routes\/?$/, keys: [] },
  { name: 'routes_other', re: /^\/routes\/other\/?$/, keys: [] },
  { name: 'trip', re: /^\/trip\/?$/, keys: [] },
  { name: 'journey', re: /^\/journey\/?$/, keys: [] },
  { name: 'guide', re: /^\/guide\/?$/, keys: [] },
  { name: 'share_start', re: /^\/share\/start\/?$/, keys: [] },
  { name: 'viewer', re: /^\/t\/([A-Za-z0-9]{6,32})\/?$/, keys: ['id'] },
  { name: 'help', re: /^\/help\/?$/, keys: [] },
  { name: 'where', re: /^\/where\/?$/, keys: [] },
  { name: 'settings', re: /^\/settings\/?$/, keys: [] },
  { name: 'settings_sub', re: /^\/settings\/(me|places|family|size|lang|colour|sound|route|more)\/?$/, keys: ['sub'] },
  { name: 'about', re: /^\/about\/?$/, keys: [] },
  { name: 'privacy', re: /^\/privacy\/?$/, keys: [] },
  // 2.0.4-rc.2: hidden Grab link test page (not linked, noindex).
  { name: 'lab_taxi', re: /^\/lab\/taxi\/?$/, keys: [] },
  { name: 'welcome', re: /^\/welcome\/?$/, keys: [] },
  { name: 'welcome_step', re: /^\/welcome\/(size|name|home)\/?$/, keys: ['step'] },
  { name: 'family', re: /^\/family\/?$/, keys: [] },
  { name: 'family_edit', re: /^\/family\/edit\/?$/, keys: [] },
  { name: 'setup_start', re: /^\/setup\/start\/?$/, keys: [] },
  { name: 'setup', re: /^\/setup\/?$/, keys: [] },
  { name: 'places', re: /^\/places\/?$/, keys: [] },
  { name: 'battery', re: /^\/battery\/?$/, keys: [] },
  { name: 'setup_import', re: /^\/s\/([A-Za-z0-9]{6,32})\/?$/, keys: ['code'] },
  // ── 2.0 round A (Home + Search) route table: add below, keep this line ──

  // ── 2.0 round B (Routes + Guidance) route table: add below, keep this line ──

  // ── 2.0 round C (Help, Driver, Viewer, Settings, other) route table: add below, keep this line ──

  // ── end of 2.0 round blocks (route table) ──
];

export function matchRoute(url: string): RouteMatch {
  const u = new URL(url, 'http://x');
  for (const r of TABLE) {
    const m = r.re.exec(u.pathname);
    if (m) {
      const params: Record<string, string> = {};
      r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1] ?? '')));
      return { name: r.name, path: u.pathname, params, query: u.searchParams };
    }
  }
  return { name: 'not_found', path: u.pathname, params: {}, query: u.searchParams };
}

/** Public standalone pages: Back from them leaves the app (no seeded Home entry). L1 /privacy is linked from V and W. */
export const STANDALONE: ReadonlySet<RouteName> = new Set(['viewer', 'setup', 'privacy', 'lab_taxi']);

/** Screens that are the root of the in-app stack (no Home seeded underneath). F1 first run is a root. */
export const ROOTS: ReadonlySet<RouteName> = new Set(['home', 'welcome']);

/**
 * 2.0: a deep link (reload) to a sub-screen seeds its parent screen under it, so Back lands where she would
 * have come from (STYLE-GUIDE §4 Back targets): H3a → H3, Settings subpage → S, F1 pages → F1-lang (a root,
 * so no Home under the first run).
 */
export function deepLinkParent(m: RouteMatch): string | null {
  switch (m.name) {
    case 'routes_other':
      return '/routes';
    case 'settings_sub':
      return '/settings';
    case 'welcome_step':
      return '/welcome';
    default:
      return null;
  }
}
