/** 2.0 search controller (M7 D3, AC 15–23, 26): engine state machine ↔ API, speech, offline, recents. */
import { describe, expect, it, vi } from 'vitest';
import { signal } from '@preact/signals';
import type { Place } from '@howtogo/shared';
import type { SearchResult, SearchResults } from '../src/api/types';
import type { RecognitionApi } from '../src/platform/types';
import type { RecentTrip, SavedPlaces } from '../src/state/store';
import { ApiError } from '../src/api/errors';
import { ASSIST_LINE_MS, ASSIST_TIMEOUT_MS, createSearchController, DEBOUNCE_MS, recentRows, SILENCE_MS, toPlace, type SearchControllerDeps } from '../src/search/controller';
import { applySearchChoice, searchModeOf } from '../src/search/choose';
import { createStore } from '../src/state/store';
import { memoryKV } from '../src/state/storage';
import { pendingHome } from '../src/state/pendingHome';
import { pendingPlace } from '../src/state/address';
import { flush } from './helpers';

/** Manual clock for the controller's timers. */
function clock() {
  let now = 0;
  let id = 0;
  const q = new Map<number, { at: number; fn: () => void }>();
  return {
    set: (fn: () => void, ms: number) => (q.set(++id, { at: now + ms, fn }), id),
    clear: (h: unknown) => void q.delete(h as number),
    async tick(ms: number) {
      now += ms;
      for (const [k, t] of [...q].sort((a, b) => a[1].at - b[1].at)) {
        if (t.at <= now && q.has(k)) {
          q.delete(k);
          t.fn();
        }
      }
      await flush();
    },
  };
}

const row = (name: string, extra: Partial<SearchResult> = {}): SearchResult => ({ name, address: "11 Jalan Tan Tock Seng Singapore 308433", postal: '308433', lat: 1.32, lng: 103.84, ...extra });
const res = (rows: SearchResult[], flags: Partial<SearchResults> = {}): SearchResults => Object.assign([...rows], flags);
const FIVE = ['Tan Tock Seng Hospital', 'Tan Tock Seng MRT', 'TTSH Clinic', 'Novena Square', 'Novena MRT'].map((n, i) => row(n, i === 0 ? { zh: '陈笃生医院', zhSource: 'zhdb' } : {}));

function setup(over: Partial<SearchControllerDeps> = {}, answers: ((q: string, step?: 1) => Promise<SearchResults>) | null = null) {
  const t = clock();
  const online = signal(true);
  const calls: { q: string; step?: 1 }[] = [];
  const search = vi.fn((q: string, sig?: AbortSignal, opts?: { step?: 1 }) => {
    calls.push({ q, ...(opts?.step ? { step: opts.step } : {}) });
    const p = answers ? answers(q, opts?.step) : Promise.resolve(res(FIVE));
    return new Promise<SearchResults>((ok, no) => {
      sig?.addEventListener('abort', () => no(new Error('aborted')));
      p.then(ok, no);
    });
  });
  const recents: RecentTrip[] = [
    { to: { name: 'Tan Tock Seng Hospital', zh: '陈笃生医院', lat: 1.32, lng: 103.84 }, date: '2026-11-20' },
    { to: { name: 'Bishan MRT', lat: 1.35, lng: 103.85 }, date: '2026-11-19' },
    { to: { name: 'Tan Tock Seng Hospital', lat: 1.32, lng: 103.84 }, date: '2026-11-18' },
  ];
  const places: SavedPlaces = { home: { name: 'Blk 79 Toa Payoh Lor 4', postal: '310079', lat: 1.33, lng: 103.85 }, others: [{ name: 'TTSH', label: '诊所', lat: 1.32, lng: 103.84 }] };
  const modes: string[] = [];
  const c = createSearchController({ api: { search }, lang: () => 'zh', online, recents: () => recents, places: () => places, rememberMode: (m) => modes.push(m), timers: t, ...over });
  return { c, t, online, calls, search, modes };
}

function mic(script: { text?: string; error?: string; hang?: boolean } = { text: '陈笃生' }): RecognitionApi & { stopped: number } {
  const m = {
    stopped: 0,
    listen: async () => script.text ?? '',
    listenAll: (_l: 'zh-CN' | 'en-SG', o?: { onPartial?: (t: string) => void }) =>
      new Promise<{ text: string; alternatives: { transcript: string }[] }>((ok, no) => {
        if (script.hang) return (m.resolveHang = ok);
        o?.onPartial?.('陈笃');
        if (script.error) no(new Error(script.error));
        else ok({ text: script.text ?? '', alternatives: [{ transcript: script.text ?? '' }, { transcript: 'tan tock seng' }] });
      }),
    stop: () => void m.stopped++,
    resolveHang: (_v: { text: string; alternatives: never[] }) => {},
  };
  return m as never;
}

describe('voice: one at a time (AC 16–18)', () => {
  it('heard → layer-1 search with the speech alternatives → confirm(1) with the zh plate and "还有 4 个"', async () => {
    const { c, calls, modes } = setup({ recognition: mic() });
    await c.listen();
    await flush();
    expect(calls[0]).toEqual({ q: '陈笃生', step: 1 });
    const v = c.view.value;
    expect(v.layout).toBe('confirm');
    expect(v.prompt).toBe('is_this_it');
    expect(v.heard).toBe('陈笃生');
    expect(v.candidate).toMatchObject({ zh: '陈笃生医院', en: 'Tan Tock Seng Hospital', postal: '308433', road: "Jalan Tan Tock Seng" });
    expect(v.others).toBe(4);
    expect(v.confirmKey).toBe('go_here');
    expect(modes).toEqual(['voice']);
    expect(c.choose(v.candidate!.index)).toMatchObject({ name: 'Tan Tock Seng Hospital', zh: '陈笃生医院', postal: '308433' });
  });

  it('不是 ×3 → the list of all with 说别的 / 打字; back steps confirm(i−1) and leaves at confirm(1)', async () => {
    const { c } = setup({ recognition: mic() });
    await c.listen();
    await flush();
    expect(c.no()).toBe(true);
    expect(c.view.value.position).toBe(2);
    expect(c.back()).toBe(true);
    expect(c.view.value.position).toBe(1);
    expect(c.back()).toBe(false);
    c.no();
    c.no();
    expect(c.no()).toBe(false);
    expect(c.view.value).toMatchObject({ layout: 'list', offerRetry: true, more: 0 });
    expect(c.view.value.rows).toHaveLength(5);
  });

  it('"还有 N 个" shows the list at once', async () => {
    const { c } = setup({ recognition: mic() });
    await c.listen();
    await flush();
    c.showList();
    expect(c.view.value.layout).toBe('list');
  });

  it('did-you-mean is never auto-chosen, even with one hit (AC 20)', async () => {
    const { c } = setup({ recognition: mic() }, async () => res([row('Tan Tock Seng Hospital', { via: 'fuzzy', zh: '陈笃生医院' })], { didYouMean: true }));
    await c.listen();
    await flush();
    expect(c.view.value).toMatchObject({ layout: 'confirm', prompt: 'did_you_mean', didYouMean: true });
  });

  it('8 s of silence → voice_error no_speech (AC 16); words reset the timer', async () => {
    const m = mic({ hang: true });
    const { c, t } = setup({ recognition: m });
    void c.listen();
    expect(c.view.value.phase).toBe('listening');
    await t.tick(SILENCE_MS - 1);
    expect(c.view.value.phase).toBe('listening');
    await t.tick(1);
    expect(c.view.value).toMatchObject({ phase: 'voice_error', voiceError: 'no_speech' });
    expect(m.stopped).toBe(1);
  });

  it('permission denied → typing with the mic hidden (AC 8); network → offline', async () => {
    const a = setup({ recognition: mic({ error: 'not-allowed' }) });
    await a.c.listen();
    expect(a.c.view.value).toMatchObject({ phase: 'typing', mode: 'typed', micAvailable: false });
    const b = setup({ recognition: mic({ error: 'network' }) });
    await b.c.listen();
    expect(b.c.view.value.phase).toBe('offline');
    const none = setup({});
    expect(none.c.view.value).toMatchObject({ mode: 'typed', micAvailable: false });
  });

  it('heard nothing → "没听到声音"', async () => {
    const { c } = setup({ recognition: mic({ text: '' }) });
    await c.listen();
    expect(c.view.value).toMatchObject({ phase: 'voice_error', voiceError: 'no_speech' });
  });
});

describe('typed: 3-row list with recents (AC 19, 26)', () => {
  it('empty field shows "最近去过": newest first, each place once, zh kept', () => {
    const { c } = setup({ input: 'typed' });
    expect(c.view.value.recentRows.map((r) => [r.zh ?? null, r.en])).toEqual([
      ['陈笃生医院', 'Tan Tock Seng Hospital'],
      [null, 'Bishan MRT'],
    ]);
  });

  it('debounced input → list of 3 + "再看 2 个" → all; typed mode remembered', async () => {
    const { c, t, calls, modes } = setup({ input: 'typed' });
    c.input('tan');
    c.input('tan tock');
    await t.tick(DEBOUNCE_MS);
    await flush();
    expect(calls).toEqual([{ q: 'tan tock', step: 1 }]);
    expect(c.view.value).toMatchObject({ layout: 'list', more: 2, field: 'tan tock' });
    expect(c.view.value.rows).toHaveLength(3);
    expect(c.view.value.recentRows).toEqual([]);
    c.more();
    expect(c.view.value.rows).toHaveLength(5);
    expect(modes).toEqual(['typed']);
  });

  it('no result → none with the four actions; error → error; retry runs again', async () => {
    let fail = true;
    const { c, calls } = setup({ input: 'typed' }, async () => {
      if (fail) throw new ApiError('http', { status: 500 });
      return res([]);
    });
    c.submit('zzz');
    await flush();
    expect(c.view.value.phase).toBe('error');
    fail = false;
    c.retry();
    await flush();
    expect(c.view.value).toMatchObject({ phase: 'none', prompt: 'none', noneActions: ['type', 'postal', 'ask_family'] });
    expect(calls).toHaveLength(2);
  });
});

describe('assist two-step (AC 22)', () => {
  it('layer 1 says assist → the line after 400 ms → the full answer replaces it', async () => {
    let full!: (r: SearchResults) => void;
    const { c, t, calls } = setup({ input: 'typed' }, (_q, step) => (step === 1 ? Promise.resolve(res([row('Ang Mo Kio Hub')], { assist: true })) : new Promise((ok) => (full = ok))));
    c.submit('宏茂桥');
    await flush();
    expect(c.view.value.phase).toBe('assist');
    expect(calls).toEqual([{ q: '宏茂桥', step: 1 }, { q: '宏茂桥' }]);
    expect(c.view.value.assistLine).toBe(false);
    await t.tick(ASSIST_LINE_MS);
    expect(c.view.value.assistLine).toBe(true);
    full(res([row('Ang Mo Kio Hub'), row('Ang Mo Kio MRT', { zh: '宏茂桥' })]));
    await flush();
    expect(c.view.value).toMatchObject({ phase: 'results', assistLine: false });
    expect(c.view.value.rows.map((r) => r.zh ?? r.en)).toEqual(['Ang Mo Kio Hub', '宏茂桥']);
  });

  it('the client stops waiting after 10 s and keeps the layer-1 answer', async () => {
    const { c, t } = setup({ input: 'typed' }, (_q, step) => (step === 1 ? Promise.resolve(res([row('Ang Mo Kio Hub')], { assist: true })) : new Promise(() => {})));
    c.submit('宏茂桥');
    await flush();
    await t.tick(ASSIST_TIMEOUT_MS);
    await flush();
    expect(c.view.value).toMatchObject({ phase: 'results', assistLine: false });
    expect(c.view.value.rows).toHaveLength(1);
  });
});

describe('offline (AC 23)', () => {
  it('offline shows saved places first and recents; back online re-runs the query', async () => {
    const { c, online, calls } = setup({ input: 'typed' }, async () => {
      if (!online.value) throw new ApiError('offline');
      return res(FIVE);
    });
    online.value = false;
    expect(c.view.value.offline).toBe(true);
    expect(c.view.value.savedRows.map((r) => r.label)).toEqual(['home', '诊所']);
    expect(c.view.value.recentRows).toHaveLength(2);
    c.submit('ttsh');
    await flush();
    expect(c.view.value.phase).toBe('offline');
    expect(calls).toHaveLength(0); // the engine does not search while offline
    online.value = true;
    await flush();
    expect(calls).toEqual([{ q: 'ttsh', step: 1 }]);
    expect(c.view.value.phase).toBe('results');
    c.dispose();
  });
});

describe('choose per mode (1.x pick, QA-72/78)', () => {
  const place: Place = toPlace(row('Tan Tock Seng Hospital', { zh: '陈笃生医院' }));
  it('to → plan.to (zh kept) → routes; from → plan.from', () => {
    const store = createStore(memoryKV(), memoryKV());
    expect(applySearchChoice(store, 'to', place)).toEqual({ next: 'routes' });
    expect(store.plan.value.to).toMatchObject({ name: 'Tan Tock Seng Hospital', zh: '陈笃生医院' });
    expect(applySearchChoice(store, 'from', place)).toEqual({ next: 'back' });
    expect(store.plan.value.from?.name).toBe('Tan Tock Seng Hospital');
  });
  it('place: saves; no postal → Which block? first; replace keeps the label (换地址)', () => {
    const store = createStore(memoryKV(), memoryKV());
    store.places.value = { others: [{ name: 'Old clinic', label: '诊所', lat: 1, lng: 103 }] };
    expect(applySearchChoice(store, 'place', place, { replace: 0 })).toEqual({ next: 'back', toast: 'place-changed' });
    expect(store.places.value.others[0]).toMatchObject({ name: 'Tan Tock Seng Hospital', label: '诊所', zh: '陈笃生医院' });
    expect(applySearchChoice(store, 'place', { name: 'Toa Payoh', lat: 1.33, lng: 103.85 })).toEqual({ next: 'back' });
    expect(pendingPlace.value?.name).toBe('Toa Payoh');
    expect(applySearchChoice(store, 'place', { ...place, lat: 1.4 })).toEqual({ next: 'back', toast: 'place-saved' });
    expect(store.places.value.others).toHaveLength(2);
  });
  it('home → pendingHome; add → G2 stops', () => {
    const store = createStore(memoryKV(), memoryKV());
    applySearchChoice(store, 'home', place);
    expect(pendingHome.value?.name).toBe('Tan Tock Seng Hospital');
    store.setPlan({ to: { name: 'A', lat: 1, lng: 103 } });
    expect(applySearchChoice(store, 'add', place)).toMatchObject({ next: 'back', toast: 'stop-added', stops: 2 });
  });
  it('mode from the route query', () => {
    expect(searchModeOf(new URLSearchParams('mode=home'))).toBe('home');
    expect(searchModeOf(new URLSearchParams('field=from'))).toBe('from');
    expect(searchModeOf(new URLSearchParams(''))).toBe('to');
  });
  it('recentRows caps at 5', () => {
    const many: RecentTrip[] = Array.from({ length: 8 }, (_, i) => ({ to: { name: `P${i}`, lat: 1 + i, lng: 103 }, date: '2026-11-01' }));
    expect(recentRows(many)).toHaveLength(5);
  });
});
