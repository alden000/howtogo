/**
 * QA 2.0 helpers (M7 "Calm and big"). Hermetic: every /api call is answered by Playwright (no network),
 * fonts from third parties are aborted (and recorded so AC 2 can fail on them).
 *
 * Selectors: data-testids from qa/tests/v20/SELECTORS.md (the Developer contract) + exact zh/en copy from
 * creative/STYLE-GUIDE.md v2.0. `need()` turns a missing screen into one clear failure line:
 * "2.0 UI missing: [data-testid=…]" — that is the expected failure until the screen rounds land.
 *
 * Privacy (owner rules): no personal email, no owner domains/URLs/IPs/hostnames anywhere in here.
 */
import { expect, type Locator, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { FIXTURES, FIXTURE_T0 } from '../../../src/shared/test/fixtures/index';
import { busMrtTransfer } from './fixtures20';
import { FIXED_CLOCK, pinClock, stubVoices, type VoiceSet } from '../../../src/web/e2e/stable';

/** QA-87: the shared pinned clock (src/web/e2e/stable.ts), a Wednesday morning → 早上好 · 星期三. */
export const FIXED = FIXED_CLOCK;
export const SIZES = { 85: 'small', 100: 'standard', 125: 'large', 150: 'xlarge', 200: 'xxlarge' } as const;
export type Pct = keyof typeof SIZES;
export const VIEWPORTS = { 360: { width: 360, height: 740 }, 390: { width: 390, height: 844 } } as const;

/** One testid (or several alternatives, comma-joined) → a locator. */
export const tid = (page: Page | Locator, id: string) =>
  (page as Page).locator(id.split(',').map((s) => `[data-testid="${s.trim()}"]`).join(','));
/** The step card: one shared StepCard, testid `stepcard` (2.0 integration; `stepfull` is gone). */
export const STEP = 'stepcard';

/** Wait for a 2.0 element; a timeout reads as "the 2.0 screen is not built yet". */
export async function need(page: Page, id: string, timeout = 6000): Promise<Locator> {
  const l = tid(page, id).first();
  await expect(l, `2.0 UI missing: [data-testid=${id}]`).toBeVisible({ timeout });
  return l;
}

// ------------------------------------------------------------------ fixture data
export const TTSH = { name: 'Tan Tock Seng Hospital', address: '11 Jalan Tan Tock Seng Singapore 308433', postal: '308433', lat: 1.32135, lng: 103.8465, zh: '陈笃生医院', zhSource: 'zhdb' };
export const TTSH_MRT = { name: 'Novena MRT Station', address: '12 Novena Rd', postal: '307580', lat: 1.3204, lng: 103.8436, zh: '诺维娜', zhSource: 'station' };
export const NO_ZH = { name: 'Tan Tock Seng Medical Centre', address: '10 Jalan Tan Tock Seng Singapore 308436', postal: '308436', lat: 1.3215, lng: 103.8462 };
export const MARKER = { name: 'H.S. of Tan Tock Seng', address: 'Jalan Tan Tock Seng', postal: '', lat: 1.3216, lng: 103.8463 };
export const TEN = Array.from({ length: 10 }, (_, i) => ({ name: `Tan Tock Seng Place ${i + 1}`, address: `${i + 1} Jalan Tan Tock Seng Singapore 30843${i}`, postal: `30843${i}`, lat: 1.32 + i / 1000, lng: 103.84 }));
export const HOME = { name: 'Blk 79 Toa Payoh Lor 4', address: '79 Lorong 4 Toa Payoh Singapore 310079', postal: '310079', lat: 1.3355, lng: 103.8505 };
export const CLINIC = { label: '诊所', ...TTSH };
export const PLACES = { home: HOME, others: [CLINIC] };
export const CONTACTS = [{ name: '美玲', relation: 'daughter', phone: '+6591234567', callMe: '妈妈', lang: 'zh' }];

/** LTA stop index rows the fixture route uses (toaPayohToTTSH: board 52009, alight 50111, bus 139). */
export const STOPS_FULL = {
  asOf: '2026-11-18',
  stops: [
    { code: '52009', name: 'Toa Payoh Int', road: 'Lor 6 Toa Payoh', services: ['8', '13', '26', '57', '88', '139', '142', '143', '157'] },
    { code: '50111', name: 'Tan Tock Seng Hosp', road: 'Jln Tan Tock Seng', services: ['21', '124', '139'] },
  ],
};
/** "Missing data" fixture: no stop index (the preview today, OQ2) → only her service, no code beyond OneMap, no "+N". */
export const STOPS_NONE = { asOf: null, stops: [] };

const shift = <T>(b: T, d: number): T =>
  JSON.parse(JSON.stringify(b), (k, v) => (typeof v === 'number' && /(startTime|endTime|arrival|departure|date)$/i.test(k) && v > 1e12 ? v + d : v));
const QA_FIXTURES = { busMrtTransfer };
export const routeBody = (name: keyof typeof FIXTURES | keyof typeof QA_FIXTURES = 'toaPayohToTTSH') =>
  shift(name in QA_FIXTURES ? QA_FIXTURES[name as keyof typeof QA_FIXTURES] : FIXTURES[name as keyof typeof FIXTURES], FIXED.getTime() + 60_000 - FIXTURE_T0);

type Reply = { status: number; body?: unknown; delayMs?: number };
export interface Api20 {
  search?: (q: string, u: URL) => Reply;
  route?: (u: URL) => Reply;
  stops?: (u: URL) => Reply;
  alerts?: Reply;
  lifts?: Reply;
  /** /api/bus-arrival (default: bus 139 in 4 min, live). */
  bus?: (u: URL) => Reply;
}
/** Stub every /api call; returns the list of called paths (for "called once" / "not on the Home path" checks). */
export async function api20(page: Page, o: Api20 = {}) {
  const calls: string[] = [];
  // QA-100 (2.0.2): context-level, not page-level. Once the app's service worker controls the page, it answers
  // /api/* (except share/health) and OneMap tiles itself with its own fetch(); page.route never sees those, so they
  // reached `vite preview` (SPA fallback: index.html with 200 → routes-error) or the real tile server. Chromium
  // routes service-worker requests through BrowserContext.route. Later registrations win, so a second boot20()
  // in the same test still overrides the first (the old `page.unroute('**/api/**')` calls are now harmless no-ops).
  await page.context().route('**/api/**', async (r) => {
    const u = new URL(r.request().url());
    calls.push(u.pathname + u.search);
    const send = async (x: Reply) => {
      if (x.delayMs) await new Promise((res) => setTimeout(res, x.delayMs));
      return r.fulfill({ status: x.status, contentType: 'application/json', body: JSON.stringify(x.body ?? { error: { code: 'upstream_error' } }) }).catch(() => {});
    };
    const p = u.pathname;
    if (p === '/api/search') return send(o.search ? o.search(u.searchParams.get('q') ?? '', u) : { status: 200, body: { results: [TTSH, TTSH_MRT, NO_ZH] } });
    if (p === '/api/route') return send(o.route ? o.route(u) : { status: 200, body: routeBody() });
    if (p === '/api/stops') return send(o.stops ? o.stops(u) : { status: 200, body: STOPS_FULL });
    if (p === '/api/alerts') return send(o.alerts ?? { status: 200, body: { lines: [], asOf: FIXED.toISOString() } });
    if (p === '/api/lifts') return send(o.lifts ?? { status: 200, body: { stations: [] } });
    if (p === '/api/bus-arrival') return send(o.bus ? o.bus(u) : { status: 200, body: { services: [{ no: '139', next: { mins: 4, live: true } }] } });
    if (p === '/api/revgeocode') return send({ status: 200, body: { name: 'Toa Payoh Central', address: 'Toa Payoh Central Singapore 310177', postal: '310177', block: '177' } });
    if (p === '/api/health') return send({ status: 200, body: { ok: true } });
    return send({ status: 404 });
  });
  return calls;
}

// ------------------------------------------------------------------ boot
export interface Boot20 {
  lang?: 'zh' | 'en';
  size?: Pct;
  theme?: 'light' | 'dark';
  motion?: 'auto' | 'on' | 'off';
  name?: string;
  places?: unknown | null;
  contacts?: unknown[];
  prefs?: Record<string, unknown>;
  recents?: unknown[];
  /** Fake speech-to-text: scripted (default), none (no Web Speech API), denied (mic permission permanently denied). */
  stt?: 'ok' | 'none' | 'denied';
  path?: string;
  api?: Api20;
  /** A fresh install (no settings, first run). */
  fresh?: boolean;
  /** Extra localStorage (raw values, keys WITHOUT the `howtogo.` prefix), written before the app boots. */
  storage?: Record<string, string>;
  /** Don't pre-mark What's new 2.0 as seen. */
  whatsNew?: boolean;
  clock?: boolean;
  reducedMotion?: boolean;
  /** QA-87: speechSynthesis voices (shared stub). Default zh + en, so the no-voice trip note never races a check; 'real' = the browser's own list. */
  voices?: VoiceSet | 'real';
}
export const thirdParty: string[] = [];

export async function boot20(page: Page, o: Boot20 = {}) {
  await page.context().route(/fonts\.(googleapis|gstatic)\.com|typekit|fontawesome|cdn\./, (r) => (thirdParty.push(r.request().url()), r.abort()));
  await page.context().route('https://www.onemap.gov.sg/**', (r) => r.fulfill({ status: 204 })); // QA-100: the SW fetches tiles too
  if (o.clock !== false) await pinClock(page, FIXED);
  if (o.voices !== 'real') await stubVoices(page, o.voices ?? 'zh+en');
  if (o.reducedMotion) await page.emulateMedia({ reducedMotion: 'reduce' });
  if (o.theme) await page.emulateMedia({ colorScheme: o.theme });
  const calls = await api20(page, o.api);
  await stt(page, o.stt ?? 'ok');
  const settings = { onboarded: true, lang: o.lang ?? 'zh', textSize: SIZES[o.size ?? 100], theme: o.theme ?? 'auto', name: o.name ?? '林阿姨', motion: o.motion ?? 'auto', ...(o.whatsNew ? {} : { whatsNewSeen: '2.0' }) };
  const seed: Record<string, string> = o.fresh
    ? {}
    : {
        settings: JSON.stringify(settings),
        'whatsnew.v1': 'seen',
        ...(o.whatsNew ? {} : { 'whatsnew.v2': 'seen' }),
        ...(o.places === null ? {} : { places: JSON.stringify(o.places ?? PLACES) }),
        ...(o.contacts ? { 'family.v1': JSON.stringify(o.contacts) } : {}),
        ...(o.prefs ? { 'prefs.m34': JSON.stringify(o.prefs) } : {}),
        ...(o.recents ? { 'recents.v2': JSON.stringify(o.recents) } : {}),
      };
  Object.assign(seed, o.storage ?? {});
  const token = `qa.seeded.${Date.now()}.${Math.random()}`;
  await page.addInitScript(([s, t]) => {
    try {
      if (sessionStorage.getItem(t)) return; // seed once per boot20 call: reloads keep what the app wrote
      sessionStorage.setItem(t, '1');
      if (Object.keys(s).length || t) for (const k of Object.keys(localStorage)) if (k.startsWith('howtogo.')) localStorage.removeItem(k);
      for (const [k, v] of Object.entries(s)) localStorage.setItem('howtogo.' + k, v);
    } catch {
      /* ignore */
    }
  }, [seed, token] as const);
  await page.goto(o.path ?? '/');
  return calls;
}

/** A scripted SpeechRecognition (window.__sr = newest instance) so the real web adapter runs (fake platform STT). */
export async function stt(page: Page, mode: 'ok' | 'none' | 'denied') {
  await page.addInitScript((m) => {
    const w = window as unknown as Record<string, unknown>;
    // 2.0.5: no MediaRecorder → the Web Speech path these tests script (the recorded-clip path: e2e/voice-205.spec.ts).
    Object.defineProperty(window, 'MediaRecorder', { configurable: true, value: undefined });
    if (m === 'none') {
      delete w.SpeechRecognition;
      delete w.webkitSpeechRecognition;
      Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: undefined });
      Object.defineProperty(window, 'webkitSpeechRecognition', { configurable: true, value: undefined });
      return;
    }
    class FakeSR {
      lang = '';
      interimResults = false;
      continuous = false;
      maxAlternatives = 1;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      onstart: (() => void) | null = null;
      start() {
        w.__sr = this;
        w.__srStarts = ((w.__srStarts as number) ?? 0) + 1;
        if (m === 'denied') setTimeout(() => (this.onerror?.({ error: 'not-allowed' }), this.onend?.()), 5);
        else setTimeout(() => this.onstart?.(), 5);
      }
      stop() {
        this.onend?.();
      }
      abort() {
        this.onerror?.({ error: 'aborted' });
        this.onend?.();
      }
      addEventListener() {}
      removeEventListener() {}
    }
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: FakeSR });
    Object.defineProperty(window, 'webkitSpeechRecognition', { configurable: true, value: FakeSR });
    if (m === 'denied' && navigator.permissions) {
      const q = navigator.permissions.query.bind(navigator.permissions);
      navigator.permissions.query = ((d: PermissionDescriptor) =>
        (d.name as string) === 'microphone' ? Promise.resolve({ state: 'denied', onchange: null, addEventListener() {}, removeEventListener() {} } as unknown as PermissionStatus) : q(d)) as typeof navigator.permissions.query;
    }
  }, mode);
}
type SR = { onresult: (e: unknown) => void; onend: () => void; onerror: (e: unknown) => void; maxAlternatives: number };
/** Speech: interim words (optional), then the final transcript, then end. */
export const say = (page: Page, text: string, interim?: string) =>
  page.evaluate(
    ([t, i]) => {
      const r = (window as unknown as { __sr: SR }).__sr;
      const ev = (s: string, fin: boolean) => ({ resultIndex: 0, results: [Object.assign([{ transcript: s, confidence: 0.9 }], { isFinal: fin })] });
      if (i) r.onresult(ev(i, false));
      r.onresult(ev(t as string, true));
      r.onend();
    },
    [text, interim ?? ''] as const,
  );
export const partial = (page: Page, text: string) =>
  page.evaluate((t) => {
    const r = (window as unknown as { __sr: SR }).__sr;
    r.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: t, confidence: 0.5 }], { isFinal: false })] });
  }, text);
export const silence = (page: Page) =>
  page.evaluate(() => {
    const r = (window as unknown as { __sr: SR }).__sr;
    r.onerror({ error: 'no-speech' });
    r.onend();
  });

// ------------------------------------------------------------------ flows (Home → …)
export async function voiceSearch(page: Page, text = '陈笃生') {
  await (await need(page, 'home-voice')).click();
  await need(page, 'search-listening');
  await page.waitForFunction(() => !!(window as unknown as { __sr?: unknown }).__sr);
  await say(page, text);
  await need(page, 'confirm-title');
}
export async function typedSearch(page: Page, q = 'tan tock') {
  await (await need(page, 'home-type')).click();
  await (await need(page, 'search-input')).fill(q);
  await need(page, 'search-result-0');
}
/** Home → typed search → first row → Route options (one route). */
export async function toRoute(page: Page, q = 'tan tock') {
  await typedSearch(page, q);
  await tid(page, 'search-result-0').click();
  await need(page, 'route-card');
}
/** … → 就走这条 → (Trip detail 开始 if STYLE-GUIDE keeps it) → guidance step card. */
export async function toGuide(page: Page, q = 'tan tock') {
  await toRoute(page, q);
  await tid(page, 'go-this-way').click();
  const start = tid(page, 'start-guide');
  if (await start.isVisible().catch(() => false)) await start.click();
  await need(page, STEP);
}
export async function openHelp(page: Page) {
  await (await need(page, 'bar-help')).click();
  await need(page, 'sheet-help');
}

// ------------------------------------------------------------------ scans
/** Element fully inside the first screen (no scroll needed): top ≥ 0, bottom ≤ innerHeight, page not scrolled. */
export async function aboveFold(page: Page, id: string) {
  const l = await need(page, id);
  const r = await l.evaluate((el) => {
    let n: HTMLElement | null = el as HTMLElement;
    let scrolled = window.scrollY;
    while ((n = n.parentElement)) scrolled += n.scrollTop;
    const b = el.getBoundingClientRect();
    return { top: b.top, bottom: b.bottom, vh: window.innerHeight, scrolled };
  });
  expect(r.scrolled, `${id}: screen opened scrolled`).toBe(0);
  expect(r.top, `${id} top`).toBeGreaterThanOrEqual(0);
  expect(r.bottom, `${id} bottom ≤ fold ${r.vh}`).toBeLessThanOrEqual(r.vh + 0.5);
}
export async function minHeight(page: Page, id: string, px: number) {
  const h = await (await need(page, id)).evaluate((el) => el.getBoundingClientRect().height);
  expect(h, `${id} height ≥ ${px}`).toBeGreaterThanOrEqual(px - 0.5);
}
export const noHScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'no horizontal scroll').toBeLessThanOrEqual(1);
export const bigText = (page: Page) => page.evaluate(() => /^(xlarge|xxlarge)$/.test(document.documentElement.dataset.textSize ?? ''));

/** Clipped text, h-scroll, controls < 56 px, overlapping or < 8 px apart (AC 71/74). Sticky docks are allowed to cover content. */
export async function layoutProblems(page: Page) {
  return page.evaluate(() => {
    const out: string[] = [];
    const vis = (el: Element) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.opacity !== '0' && !el.closest('.sr,.sr-only,[hidden],.maplibregl-map') && !(r.width <= 1 && r.height <= 1); // 1 px = visually hidden (e.g. .sr-big at big text)
    };
    const name = (el: Element) => `${el.tagName.toLowerCase()}[${el.getAttribute('data-testid') ?? (el.className || '').toString().slice(0, 24)}] "${(el.textContent ?? '').trim().slice(0, 16)}"`;
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`h-scroll ${document.documentElement.scrollWidth}>${innerWidth}`);
    for (const el of document.body.querySelectorAll('h1,h2,h3,p,li,label,button,a,span,b,strong,div')) {
      if (!vis(el)) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'inline' || /auto|scroll/.test(cs.overflowX) || el.closest('svg')) continue;
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
      if (own && el.scrollWidth > el.clientWidth + 1) out.push(`clipped ${name(el)} ${el.scrollWidth}>${el.clientWidth}`);
      if (own && cs.textOverflow === 'ellipsis' && !el.closest('[data-testid=viewer-url]')) out.push(`ellipsis ${name(el)}`);
      const r = el.getBoundingClientRect();
      if (own && r.right > innerWidth + 1) out.push(`offscreen ${name(el)} right=${Math.round(r.right)}`);
    }
    const ctrls = [...document.body.querySelectorAll('button,input,a[href],select,textarea,[role=button],[role=radio],[role=switch],[role=tab]')].filter(vis);
    const top = ctrls.filter((el) => !ctrls.some((o) => o !== el && o.contains(el)));
    for (const el of top) {
      const r = el.getBoundingClientRect();
      if (getComputedStyle(el).display === 'inline' && parseFloat(getComputedStyle(el, '::after').height) >= 55.5) continue;
      if (r.height < 55.5 || r.width < 55.5) out.push(`small ${name(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    for (let i = 0; i < top.length; i++)
      for (let j = i + 1; j < top.length; j++) {
        const a = top[i]!, b = top[j]!;
        if (a.closest('.sheetwrap') !== b.closest('.sheetwrap')) continue;
        if (a.closest('.dock') || b.closest('.dock')) continue;
        const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
        const ox = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
        const oy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
        if (ox > 1 && oy > 1) out.push(`overlap ${name(a)} x ${name(b)}`);
        else if ((ox > 1 && oy > -7.5) || (oy > 1 && ox > -7.5)) out.push(`gap<8 ${name(a)} x ${name(b)}`);
      }
    return out;
  });
}

/** Hero targets ≥ 80 px, call family ≥ 96 px (AC 71). Only the ones on screen are checked. */
export const HEROES = ['home-voice', 'answer-yes', 'go-this-way', 'start-guide', 'again', 'getoff-ack', 'getoff-now-ack', 'whatsnew-ok', 'arrived-done', 'fr-next'];
export async function heroProblems(page: Page) {
  return page.evaluate((heroes) => {
    const out: string[] = [];
    for (const id of heroes)
      for (const el of document.querySelectorAll(`[data-testid="${id}"]`)) {
        const r = el.getBoundingClientRect();
        if (r.height && r.height < 79.5) out.push(`hero ${id} ${Math.round(r.height)}px < 80`);
      }
    for (const el of document.querySelectorAll('[data-testid="help-call"],[data-testid="help-add"]')) {
      const r = el.getBoundingClientRect();
      if (r.height && r.height < 95.5) out.push(`call ${Math.round(r.height)}px < 96`);
    }
    return out;
  }, HEROES);
}

/** AAA text contrast (≥ 7 : 1) of every visible own-text node against its real (blended) background — the
 * creative/redesign/v2/tools/render.js `audit` method, ported to the built app (AC 70). */
export async function contrastProblems(page: Page, min = 7) {
  return page.evaluate((MIN) => {
    const out: string[] = [];
    const parse = (s: string) => {
      const m = s.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const p = m[1]!.split(/[ ,/]+/).filter(Boolean).map(Number);
      return { r: p[0]!, g: p[1]!, b: p[2]!, a: p.length > 3 ? p[3]! : 1 };
    };
    type C = { r: number; g: number; b: number; a: number };
    const lum = (c: C) => {
      const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
      return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
    };
    const blend = (fg: C, bg: C): C => ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1 });
    const bgOf = (el: Element) => {
      const stack: C[] = [];
      for (let e: Element | null = el; e; e = e.parentElement) {
        const c = parse(getComputedStyle(e).backgroundColor);
        if (c && c.a > 0) {
          stack.push(c);
          if (c.a >= 1) break;
        }
      }
      let bg: C = { r: 255, g: 255, b: 255, a: 1 };
      for (let k = stack.length - 1; k >= 0; k--) bg = blend(stack[k]!, bg);
      return bg;
    };
    for (const el of document.body.querySelectorAll('*')) {
      if (el.closest('svg,.maplibregl-map,[data-deco],.sr,.sr-only,[hidden]')) continue;
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && /[\p{L}\p{N}]/u.test(n.textContent ?? ''));
      if (!own) continue;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (!r.width || !r.height || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
      if (r.width <= 1 && r.height <= 1) continue; // visually-hidden SR text
      const fg = parse(cs.color);
      if (!fg) continue;
      const bg = bgOf(el);
      const f = blend({ ...fg, a: fg.a * Number(cs.opacity) }, bg);
      const L1 = lum(f), L2 = lum(bg);
      const cr = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
      if (cr < MIN) out.push(`${(el.getAttribute('data-testid') ?? el.tagName).slice(0, 20)} "${(el.textContent ?? '').trim().slice(0, 16)}" ${cr.toFixed(2)}`);
    }
    return out;
  }, min);
}

/** Running animations/transitions with duration > 0 (AC 73 reduce motion). */
export const runningMotion = (page: Page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState === 'running' && Number((a.effect?.getComputedTiming().duration as number) ?? 0) > 0)
      .map((a) => `${(a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty ?? 'anim'} on ${((a.effect as KeyframeEffect)?.target as Element)?.getAttribute?.('data-testid') ?? ((a.effect as KeyframeEffect)?.target as Element)?.className}`),
  );

export async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).exclude('.maplibregl-canvas').analyze();
  return r.violations.map((v) => `${v.id}(${v.impact}) ×${v.nodes.length}: ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
}

/** CLS from a PerformanceObserver installed before the app boots (AC 67 layout-shift e2e). */
export async function clsProbe(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __cls: number }).__cls = 0;
    try {
      new PerformanceObserver((l) => {
        for (const e of l.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value;
      }).observe({ type: 'layout-shift', buffered: true });
    } catch {
      /* ignore */
    }
  });
}
export const cls = (page: Page) => page.evaluate(() => (window as unknown as { __cls: number }).__cls);

export const ls = (page: Page, key: string) => page.evaluate((k) => localStorage.getItem('howtogo.' + k), key);
export const lsJSON = async <T = unknown>(page: Page, key: string) => JSON.parse((await ls(page, key)) ?? 'null') as T;
