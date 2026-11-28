/**
 * 2.0.2 voice start in the tap (owner: "the microphone permission option was never shown"). Chrome shows its mic
 * prompt only when SpeechRecognition.start() runs inside the user's tap: Home starts listening synchronously in the
 * click handler, Search adopts that session, and an already-refused mic is never asked again.
 */
import { h, render } from 'preact';
import { signal } from '@preact/signals';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createWebPlatform } from '../src/platform/web';
import { createSearchController } from '../src/search/controller';
import { micPermission, resetMicPermission, startVoice, takeVoice, watchMicPermission } from '../src/search/voiceStart';
import { ServicesContext, type Services } from '../src/context';
import { createStore } from '../src/state/store';
import { memoryKV } from '../src/state/storage';
import { createRouter } from '../src/router/router';
import type { Api } from '../src/api/types';
import { flush } from './helpers';

type Made = { lang: string; onresult: ((e: unknown) => void) | null; onerror: ((e: unknown) => void) | null; onend: (() => void) | null };
let made: Made[];
class FakeSR {
  lang = '';
  interimResults = false;
  maxAlternatives = 1;
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  onend: (() => void) | null = null;
  start() {
    made.push(this);
  }
  stop() {
    this.onend?.();
  }
}
const final = (r: Made, t: string) => {
  r.onresult!({ results: [Object.assign([{ transcript: t, confidence: 0.9 }], { isFinal: true })] });
  r.onend!();
};

beforeEach(() => {
  made = [];
  resetMicPermission();
  vi.stubGlobal('webkitSpeechRecognition', FakeSR);
});
afterEach(() => vi.unstubAllGlobals());

describe('2.0.2 start-in-gesture', () => {
  it('web recognition calls start() synchronously on the first listen (no lazy chunk before it)', () => {
    const p = createWebPlatform();
    void p.recognition!.listenAll!('zh-CN');
    expect(made).toHaveLength(1);
  });

  it('Home voice hero: start() runs inside the click handler, then Search adopts the running session', async () => {
    const platform = createWebPlatform();
    const store = createStore(memoryKV({ 'howtogo.settings': JSON.stringify({ onboarded: true, lang: 'zh', whatsNewSeen: '2.0' }), 'howtogo.whatsnew.v1': 'seen', 'howtogo.homeNudge.v1': '1' }), memoryKV());
    const router = createRouter(window);
    const nav = vi.spyOn(router, 'navigate').mockImplementation(() => {});
    const never = () => new Promise<never>(() => {});
    const api = new Proxy({}, { get: () => never }) as unknown as Api;
    const services = { store, router, api, platform, runtime: {} as Services['runtime'], mode: { demo: false, mock: false }, flags: new Set<string>() } as Services;
    const { Home } = await import('../src/views/Home');
    const host = document.createElement('div');
    document.body.appendChild(host);
    render(h(ServicesContext.Provider, { value: services }, h(Home, {})), host);
    await flush();
    const btn = host.querySelector<HTMLButtonElement>('[data-testid="home-voice"]')!;
    expect(btn).toBeTruthy();
    let inHandler = -1;
    btn.addEventListener('click', () => (inHandler = made.length)); // runs right after Home's own handler
    btn.click();
    expect(inHandler).toBe(1); // started during the click dispatch, before any await
    expect(nav).toHaveBeenCalledWith('/search?voice=1');

    // Search (controller) adopts that session: no second start(), and the words reach the screen.
    const ctl = createSearchController({
      api: { search: async () => Object.assign([], {}) },
      recognition: platform.recognition,
      lang: () => 'zh',
      online: signal(true),
      recents: () => [],
      places: () => ({ others: [] }),
      adopt: takeVoice,
    });
    void ctl.listen();
    expect(made).toHaveLength(1);
    expect(ctl.state.peek().phase).toBe('listening');
    final(made[0]!, '陈笃生医院');
    await flush();
    expect(ctl.state.peek().query).toBe('陈笃生医院');
    ctl.dispose();
    render(null, host);
    host.remove();
  });

  it('Search mic button: controller.listen() calls start() before its first await', () => {
    const platform = createWebPlatform();
    const ctl = createSearchController({ api: { search: async () => Object.assign([], {}) }, recognition: platform.recognition, lang: () => 'zh', online: signal(true), recents: () => [], places: () => ({ others: [] }) });
    void ctl.listen();
    expect(made).toHaveLength(1);
    ctl.dispose();
  });

  it('adopted session that the browser refuses (not-allowed) → the denied state (how-to-allow sheet)', async () => {
    const platform = createWebPlatform();
    startVoice(platform.recognition!, 'zh');
    const ctl = createSearchController({ api: { search: async () => Object.assign([], {}) }, recognition: platform.recognition, lang: () => 'zh', online: signal(true), recents: () => [], places: () => ({ others: [] }), adopt: takeVoice });
    void ctl.listen();
    made[0]!.onerror!({ error: 'not-allowed' });
    made[0]!.onend!();
    await flush();
    expect(ctl.view.peek().voiceError).toBe('denied');
    expect(ctl.view.peek().micAvailable).toBe(false);
    ctl.dispose();
  });
});

describe('2.0.2 microphone permission', () => {
  const perms = (state: string) => {
    const st = { state, addEventListener: vi.fn((_: string, f: () => void) => (st.change = f)), change: null as null | (() => void) };
    return { st, nav: { permissions: { query: vi.fn(async () => st) } } as unknown as Navigator };
  };
  it('follows navigator.permissions microphone state', async () => {
    const { st, nav } = perms('prompt');
    watchMicPermission(nav);
    await flush();
    expect(micPermission.value).toBe('prompt');
    st.state = 'denied';
    st.change!();
    expect(micPermission.value).toBe('denied');
  });
  it('unknown permission name (Firefox) stays unknown', async () => {
    watchMicPermission({ permissions: { query: async () => Promise.reject(new TypeError('bad name')) } } as unknown as Navigator);
    await flush();
    expect(micPermission.value).toBe('unknown');
  });
  it('already denied: startVoice does not ask again; the controller goes straight to denied without start()', async () => {
    const { nav } = perms('denied');
    watchMicPermission(nav);
    await flush();
    const platform = createWebPlatform();
    expect(startVoice(platform.recognition!, 'zh')).toBeNull();
    const ctl = createSearchController({
      api: { search: async () => Object.assign([], {}) },
      recognition: platform.recognition,
      lang: () => 'zh',
      online: signal(true),
      recents: () => [],
      places: () => ({ others: [] }),
      micDenied: () => micPermission.peek() === 'denied',
    });
    void ctl.listen();
    expect(made).toHaveLength(0);
    expect(ctl.view.peek().voiceError).toBe('denied');
    ctl.dispose();
  });
  it('partial words heard before Search adopts the session are replayed', () => {
    const platform = createWebPlatform();
    startVoice(platform.recognition!, 'zh');
    made[0]!.onresult!({ results: [Object.assign([{ transcript: '陈笃', confidence: 0 }], { isFinal: false })] });
    const got: string[] = [];
    takeVoice()!.onPartial((t) => got.push(t));
    expect(got).toEqual(['陈笃']);
    expect(takeVoice()).toBeNull();
  });
});
