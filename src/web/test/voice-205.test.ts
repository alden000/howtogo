/**
 * 2.0.5 multilingual voice: the recorded-clip recognizer (MediaRecorder → /api/voice → Whisper + Claude), its VAD
 * stop decision, the fallback to Web Speech, and the search controller's 正在听 → 正在想 → results flow.
 */
import { signal } from '@preact/signals';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api/errors';
import { createHttpApi } from '../src/api/client';
import type { VoiceAnswer } from '../src/api/types';
import { VAD, VOICE_OPT_IN_KEY, voiceOptIn, canRecord, cooldownFor, heardOf, makeCloudRecognition, rmsOf, vadInit, vadStep, type VadState } from '../src/platform/cloudVoice';
import type { Heard, ListenOptions, RecognitionApi } from '../src/platform/types';
import { createSearchController } from '../src/search/controller';
import { resetMicPermission, startVoice } from '../src/search/voiceStart';
import { voiceGuessRepeats } from '../src/search/voiceGuess';

/** Runs `frames` (rms per 66 ms frame) through the VAD; returns the decision and the frame index it came at. */
function run(frames: number[], cfg = VAD) {
  let s: VadState = vadInit(0);
  for (let i = 0; i < frames.length; i++) {
    const r = vadStep(s, frames[i]!, (i + 1) * 66, cfg);
    s = r.s;
    if (r.d !== 'go') return { d: r.d, at: (i + 1) * 66, s };
  }
  return { d: 'go' as const, at: -1, s };
}
const quiet = (ms: number) => Array<number>(Math.round(ms / 66)).fill(0.003);
const loud = (ms: number) => Array<number>(Math.round(ms / 66)).fill(0.12);

describe('VAD stop decision (pure)', () => {
  it('stops ~1.2 s after speech ends', () => {
    const r = run([...quiet(500), ...loud(1500), ...quiet(3000)]);
    expect(r.d).toBe('stop');
    expect(r.at).toBeGreaterThanOrEqual(2000 + VAD.silenceMs - 66);
    expect(r.at).toBeLessThanOrEqual(2000 + VAD.silenceMs + 140);
  });
  it('a short pause inside a sentence does not stop it', () => {
    const r = run([...quiet(400), ...loud(800), ...quiet(700), ...loud(800), ...quiet(500)]);
    expect(r.d).toBe('go');
    expect(r.s.speech).toBe(true);
  });
  it('a click (shorter than speechMs) is not speech: nothing after 8 s', () => {
    const r = run([...quiet(300), ...loud(100), ...quiet(9000)]);
    expect(r.d).toBe('nothing');
    expect(r.at).toBeGreaterThanOrEqual(VAD.noSpeechMs);
  });
  it('hard stop at 12 s while still talking', () => {
    const r = run(loud(13_000));
    expect(r.d).toBe('stop');
    expect(r.at).toBeGreaterThanOrEqual(VAD.maxMs);
    expect(r.at).toBeLessThan(VAD.maxMs + 70);
  });
  it('a noisy room raises the threshold (steady noise is never speech)', () => {
    expect(run(Array<number>(Math.round(9000 / 66)).fill(0.03)).d).toBe('nothing');
  });
  it('rmsOf', () => {
    expect(rmsOf(new Float32Array([0.5, -0.5, 0.5, -0.5]))).toBeCloseTo(0.5);
    expect(rmsOf(new Float32Array())).toBe(0);
  });
});

describe('2.0.5-rc.2 opt-in flag', () => {
  it('?voice=whisper turns it on and is remembered; ?voice=web turns it off; Search voice=1 is ignored', () => {
    const m = new Map<string, string>();
    const kv = { get: (k: string) => m.get(k) ?? null, set: (k: string, v: string) => void m.set(k, v), remove: (k: string) => void m.delete(k) };
    expect(voiceOptIn(new URLSearchParams(''), kv)).toBe(false);
    expect(voiceOptIn(new URLSearchParams('voice=whisper'), kv)).toBe(true);
    expect(m.get(VOICE_OPT_IN_KEY)).toBe('1');
    expect(voiceOptIn(new URLSearchParams(''), kv)).toBe(true);
    expect(voiceOptIn(new URLSearchParams('voice=1'), kv)).toBe(true);
    expect(voiceOptIn(new URLSearchParams('voice=web'), kv)).toBe(false);
    expect(voiceOptIn(new URLSearchParams(''), kv)).toBe(false);
  });
});

describe('answer shaping and fallback rules', () => {
  it('first query = the search, all queries = alternatives, the clean heard kept (not the transcript)', () => {
    expect(heardOf({ said: '我要去 Toa Payoh 巴刹', heard: 'Toa Payoh 巴刹', lang: 'zh', queries: ['Toa Payoh market', 'Toa Payoh'] })).toEqual({
      text: 'Toa Payoh market',
      alternatives: [
        { transcript: 'Toa Payoh market', confidence: 0 },
        { transcript: 'Toa Payoh', confidence: 0 },
      ],
      asked: 'Toa Payoh 巴刹',
    });
    expect(heardOf({ said: '', heard: '', lang: '', queries: [] })).toEqual({ text: '', alternatives: [] });
  });
  it('cooldown: cap → 1 h, 429 → Retry-After (≥ 60 s), 5xx / timeout / network → 2 min, clip problems → none', () => {
    expect(cooldownFor(new ApiError('http', { status: 429, code: 'voice_cap' }))).toBe(3_600_000);
    expect(cooldownFor(new ApiError('http', { status: 429, code: 'rate_limited', retryAfterS: 90 }))).toBe(90_000);
    expect(cooldownFor(new ApiError('http', { status: 429, code: 'rate_limited', retryAfterS: 5 }))).toBe(60_000);
    expect(cooldownFor(new ApiError('http', { status: 502, code: 'voice_failed' }))).toBe(120_000);
    expect(cooldownFor(new ApiError('timeout'))).toBe(120_000);
    expect(cooldownFor(new ApiError('network'))).toBe(120_000);
    expect(cooldownFor(new ApiError('http', { status: 413, code: 'too_large' }))).toBeNull();
    expect(cooldownFor(new ApiError('http', { status: 400, code: 'too_short' }))).toBeNull();
  });
  it('canRecord needs MediaRecorder, getUserMedia and an AudioContext', () => {
    const g = { MediaRecorder: function () {}, AudioContext: function () {}, navigator: { mediaDevices: { getUserMedia() {} } } };
    expect(canRecord(g as unknown as typeof globalThis)).toBe(true);
    expect(canRecord({ ...g, MediaRecorder: undefined } as unknown as typeof globalThis)).toBe(false);
    expect(canRecord({ ...g, navigator: {} } as unknown as typeof globalThis)).toBe(false);
  });
  it('client: POST /api/voice with the clip type; a said without queries searches said; no heard → said', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const api = createHttpApi({
      base: '',
      fetch: (async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        return new Response(JSON.stringify({ said: 'Bishan', lang: 'en', queries: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }) as unknown as typeof fetch,
    });
    const a = await api.voice!(new Blob([new Uint8Array(400)], { type: 'audio/webm;codecs=opus' }));
    expect(a).toEqual({ said: 'Bishan', heard: 'Bishan', lang: 'en', queries: ['Bishan'] });
    expect(calls[0]!.url).toBe('/api/voice');
    expect(calls[0]!.init.method).toBe('POST');
    expect((calls[0]!.init.headers as Record<string, string>)['Content-Type']).toBe('audio/webm;codecs=opus');
  });
  it("client: the server's heard is passed through (trimmed)", async () => {
    const api = createHttpApi({
      base: '',
      fetch: (async () =>
        new Response(JSON.stringify({ said: "or else you don't borrow Market", heard: ' Tiong Bahru Market ', lang: 'en', queries: ['Tiong Bahru Market'] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })) as unknown as typeof fetch,
    });
    const a = await api.voice!(new Blob([new Uint8Array(400)], { type: 'audio/webm' }));
    expect(a.heard).toBe('Tiong Bahru Market');
    expect(heardOf(a).asked).toBe('Tiong Bahru Market');
  });
});

// ---------- the recorder against fake browser audio ----------

let level = 0;
let recorders: FakeRecorder[] = [];
let gum: ReturnType<typeof vi.fn>;
class FakeRecorder {
  static isTypeSupported = (m: string) => m === 'audio/webm;codecs=opus';
  state: 'inactive' | 'recording' = 'inactive';
  mimeType: string;
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor(_s: unknown, o: { mimeType?: string }) {
    this.mimeType = o.mimeType ?? '';
    recorders.push(this);
  }
  start() {
    this.state = 'recording';
  }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob([new Uint8Array(3000)], { type: this.mimeType }) });
    this.onstop?.();
  }
}
class FakeAudioContext {
  createAnalyser() {
    return { fftSize: 0, getFloatTimeDomainData: (b: Float32Array) => b.fill(level) };
  }
  createMediaStreamSource() {
    return { connect() {} };
  }
  close() {
    return Promise.resolve();
  }
}
const stream = { getTracks: () => [{ stop: vi.fn() }] };

function fakeWebSpeech(text = 'web speech words'): RecognitionApi & { starts: number } {
  const f = {
    starts: 0,
    listen: async () => text,
    listenAll: async (_l: string, o?: ListenOptions): Promise<Heard> => {
      f.starts++;
      o?.onPartial?.(text);
      return { text, alternatives: [] };
    },
    stop() {},
  };
  return f;
}

beforeEach(() => {
  vi.useFakeTimers();
  level = 0;
  recorders = [];
  gum = vi.fn(() => Promise.resolve(stream));
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  vi.stubGlobal('AudioContext', FakeAudioContext);
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: gum } });
  resetMicPermission();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const answer: VoiceAnswer = { said: '我要去 Toa Payoh 巴刹', heard: 'Toa Payoh 巴刹', lang: 'zh', queries: ['Toa Payoh market', 'Toa Payoh'] };

describe('cloud recognizer', () => {
  it('getUserMedia runs synchronously in the call (tap); speech then 1.2 s quiet → upload → heard', async () => {
    const post = vi.fn(async (_b: Blob) => answer);
    const rec = makeCloudRecognition({ post, online: () => true });
    const stages: string[] = [];
    const levels: number[] = [];
    const p = rec.listenAll!('zh-CN', { onStage: (s) => stages.push(s), onLevel: (l) => levels.push(l) });
    expect(gum).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(0);
    level = 0.12;
    await vi.advanceTimersByTimeAsync(1000);
    level = 0.002;
    await vi.advanceTimersByTimeAsync(1400);
    const h = await p;
    expect(stages).toEqual(['speaking', 'thinking']);
    expect(Math.max(...levels)).toBeGreaterThan(0.5);
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0]![0].type).toBe('audio/webm;codecs=opus');
    expect(h.text).toBe('Toa Payoh market');
    expect(h.asked).toBe('Toa Payoh 巴刹');
  });
  it('no speech for 8 s → nothing is sent, empty result', async () => {
    const post = vi.fn(async () => answer);
    const p = makeCloudRecognition({ post, online: () => true }).listenAll!('zh-CN');
    await vi.advanceTimersByTimeAsync(VAD.noSpeechMs + 200);
    expect(await p).toEqual({ text: '', alternatives: [] });
    expect(post).not.toHaveBeenCalled();
  });
  it('a refused mic → not-allowed (the "how to allow" sheet), nothing recorded', async () => {
    gum.mockImplementation(() => Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' })));
    await expect(makeCloudRecognition({ post: vi.fn(), online: () => true }).listenAll!('zh-CN')).rejects.toThrow('not-allowed');
    expect(recorders).toHaveLength(0);
  });
  it('the server is resting (429 cap) → Web Speech listens at once ("again"), and on the next taps too', async () => {
    const post = vi.fn(async () => {
      throw new ApiError('http', { status: 429, code: 'voice_cap' });
    });
    const web = fakeWebSpeech();
    const rec = makeCloudRecognition({ post, fallback: web, online: () => true });
    const stages: string[] = [];
    const p = rec.listenAll!('zh-CN', { onStage: (s) => stages.push(s) });
    await vi.advanceTimersByTimeAsync(700);
    rec.stop(); // the user taps 停止 after speaking (≥ 0.5 s recorded)
    const h = await p;
    expect(post).toHaveBeenCalledTimes(1);
    expect(stages).toContain('again');
    expect(h.text).toBe('web speech words');
    // Next tap: straight to Web Speech, no recording.
    gum.mockClear();
    await rec.listenAll!('zh-CN');
    expect(gum).not.toHaveBeenCalled();
    expect(web.starts).toBe(2);
  });
  it('offline → Web Speech (or a network error without it)', async () => {
    const web = fakeWebSpeech();
    await makeCloudRecognition({ post: vi.fn(), fallback: web, online: () => false }).listenAll!('en-SG');
    expect(web.starts).toBe(1);
    expect(gum).not.toHaveBeenCalled();
    await expect(makeCloudRecognition({ post: vi.fn(), online: () => false }).listenAll!('en-SG')).rejects.toThrow('network');
  });
  it('a clip problem (413) without fallback → error, no cooldown', async () => {
    const post = vi.fn(async () => {
      throw new ApiError('http', { status: 413, code: 'too_large' });
    });
    const rec = makeCloudRecognition({ post, online: () => true });
    const p = rec.listenAll!('zh-CN');
    await vi.advanceTimersByTimeAsync(700);
    rec.stop();
    await expect(p).rejects.toThrow('error');
  });
});

describe('search controller with cloud voice', () => {
  it('正在听 (meter) → 正在想 → the first query searched, the others as alternatives, heard shown', async () => {
    let release: (a: VoiceAnswer) => void = () => {};
    const post = vi.fn((_b: Blob) => new Promise<VoiceAnswer>((r) => (release = r)));
    const searches: { q: string; alts?: string[] }[] = [];
    const ctl = createSearchController({
      api: {
        search: async (q, _s, o) => {
          searches.push({ q, ...(o?.alternatives ? { alts: o.alternatives } : {}) });
          return Object.assign([{ name: 'TOA PAYOH MARKET', lat: 1.33, lng: 103.85, address: '74 LORONG 4 TOA PAYOH', postal: '310074' }], {});
        },
      },
      recognition: makeCloudRecognition({ post, online: () => true }),
      lang: () => 'zh',
      online: signal(true),
      recents: () => [],
      places: () => ({ others: [] }),
      input: 'voice',
    });
    void ctl.listen();
    await vi.advanceTimersByTimeAsync(0);
    level = 0.12;
    await vi.advanceTimersByTimeAsync(700);
    expect(ctl.view.value.meter).toBe(true);
    expect(ctl.view.value.voiceStage).toBe('listen');
    expect(ctl.view.value.level).toBeGreaterThan(0.5);
    level = 0.002;
    // Past the old 8 s Web Speech silence timer too: the recorder times itself.
    await vi.advanceTimersByTimeAsync(1400);
    expect(ctl.view.value.voiceStage).toBe('think');
    expect(ctl.state.value.phase).toBe('listening');
    await vi.advanceTimersByTimeAsync(9000);
    expect(ctl.state.value.phase).toBe('listening');
    release(answer);
    await vi.advanceTimersByTimeAsync(10);
    expect(searches[0]).toEqual({ q: 'Toa Payoh market', alts: ['Toa Payoh'] });
    expect(ctl.view.value.asked).toBe('Toa Payoh 巴刹');
    expect(JSON.stringify(ctl.view.value)).not.toContain('我要去');
    expect(ctl.view.value.heard).toBe('Toa Payoh market');
    ctl.dispose();
  });
  it('Home tap session (startVoice) relays level and stage to Search', async () => {
    const post = vi.fn(async () => answer);
    const rec = makeCloudRecognition({ post, online: () => true });
    const s = startVoice(rec, 'zh')!;
    expect(gum).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(0);
    level = 0.12;
    await vi.advanceTimersByTimeAsync(800);
    const got: string[] = [];
    s.attach({ onStage: (st) => got.push(st), onLevel: () => got.includes('level') || got.push('level') });
    expect(got).toEqual(['level', 'speaking']);
    level = 0.002;
    await vi.advanceTimersByTimeAsync(1400);
    expect(got).toContain('thinking');
    expect((await s.heard).asked).toBe(answer.heard);
  });
});

describe('2.0.6 voice: the Found-by line', () => {
  it('hidden when the guess is what they asked for or the first voice query; kept when it adds something', () => {
    expect(voiceGuessRepeats({ guess: 'Tiong Bahru Market', asked: 'Tiong Bahru Market', query: 'Tiong Bahru Market' })).toBe(true);
    expect(voiceGuessRepeats({ guess: 'tiong bahru market', asked: '去 Tiong Bahru Market', query: 'Tiong Bahru Market' })).toBe(true);
    expect(voiceGuessRepeats({ guess: '陈笃生医院', asked: '陈笃生医院', query: 'Tan Tock Seng Hospital' })).toBe(true);
    expect(voiceGuessRepeats({ guess: 'Tan Tock Seng Hospital', asked: '陈笃生医院', query: '陈笃生医院' })).toBe(false);
    expect(voiceGuessRepeats({ asked: 'x', query: 'x' })).toBe(false);
  });
});
