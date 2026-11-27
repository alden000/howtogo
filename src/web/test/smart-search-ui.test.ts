/** 1.1 UI round: two-step search fields, H2 section/line logic, SR sentences, voice states and copy rules (STYLE-GUIDE 6g). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHttpApi } from '../src/api/client';
import type { SearchResult, SearchResults } from '../src/api/types';
import { UI as UI_GLOBAL } from '../src/i18n/ui';
import { SEARCH_UI } from '../src/i18n/search';

/** H2 copy lives in its own lazy table (QA-63); these checks read both. */
const UI = { zh: { ...UI_GLOBAL.zh, ...SEARCH_UI.zh }, en: { ...UI_GLOBAL.en, ...SEARCH_UI.en } };
import { PV_EN, PV_ZH } from '../src/i18n/privacy';
import { createWebPlatform } from '../src/platform/web';
import { ASSIST_LINE_MS, ASSIST_TIMEOUT_MS } from '../src/search/controller';
import { A20 } from '../src/i18n/a20';
import { HOME20 } from '../src/i18n/home20';

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
let pc = 0;
const hit = (name: string, via?: SearchResult['via']): SearchResult => ({ name, address: 'a', postal: String(100000 + ++pc), lat: 1.3, lng: 103.8, ...(via ? { via } : {}) });
const res = (rows: SearchResult[], flags: Partial<Omit<SearchResults, keyof SearchResult[]>> = {}): SearchResults => Object.assign([...rows], flags);

afterEach(() => vi.unstubAllGlobals());

describe('search client: two-step and the UI fields', () => {
  it('step 1 adds &step=1 and passes assist, alias and guess through', async () => {
    const fetch = vi.fn(async (_u: string | URL | Request) => json({ results: [], didYouMean: false, assist: true, alias: { zh: '竹脚妇幼医院', en: "KK Women's and Children's Hospital" }, guess: 'X' }));
    const api = createHttpApi({ base: 'https://w.example/', fetch: fetch as typeof globalThis.fetch });
    const r = await api.search('kkh', undefined, { step: 1 });
    expect(String(fetch.mock.calls[0]![0])).toBe('https://w.example/api/search?q=kkh&step=1&v=5');
    expect(r.assist).toBe(true);
    expect(r.alias).toEqual({ zh: '竹脚妇幼医院', en: "KK Women's and Children's Hospital" });
    expect(r.guess).toBe('X');
  });
  it('the full request has no step; absent flags stay absent', async () => {
    const fetch = vi.fn(async (_u: string | URL | Request) => json({ results: [hit('A', 'direct')], didYouMean: false, assist: false }));
    const r = await createHttpApi({ base: 'https://w.example/', fetch: fetch as typeof globalThis.fetch }).search('a');
    expect(String(fetch.mock.calls[0]![0])).toBe('https://w.example/api/search?q=a&v=5');
    expect(r.assist).toBeUndefined();
    expect(r.alias).toBeUndefined();
    expect(r.guess).toBeUndefined();
  });
});

describe('SR sentences and copy', () => {
  it('6g copy is exact', () => {
    expect(UI.zh.assist_line).toBe('换个说法再找找…');
    expect(UI.en.assist_line).toBe('Trying other names for it…');
    expect(UI.zh.didyoumean).toBe('你是不是要找：');
    expect(UI.en.didyoumean).toBe('Did you mean:');
    expect(UI.zh.none_s).toBe('换个说法试试，比如“医院”“巴刹”、地址或邮区编号。');
    expect(UI.en.none_s).toBe('Try other words, like “hospital”, “market”, an address or a postal code.');
    expect(UI.zh.heard_line).toBe('你说的是：“{text}”');
    expect(UI.en.heard_edit).toBe('Change');
    expect(UI.zh.listening).toBe('我在听…请说地方名字');
    expect(UI.en.v_nomic_b).toBe("You can allow it in your phone's settings, or type instead.");
  });
  it('never says AI / 智能 / 人工智能 / 机器人 / Claude in the app UI; Anthropic and Claude only on Privacy', () => {
    for (const lang of ['zh', 'en'] as const) {
      for (const [k, v] of Object.entries(UI[lang])) expect(`${k}: ${v}`).not.toMatch(/\bAI\b|智能|人工智能|机器人|Claude|Anthropic/);
    }
    expect(PV_EN.pv_3e).toContain("Anthropic's Claude");
    expect(PV_ZH.pv_3e).toContain('Anthropic 的 Claude');
  });
});

describe('voice (6g.4)', () => {
  it('2.0 controller keeps the 1.2.1 assist timings', () => {
    expect(ASSIST_TIMEOUT_MS).toBe(10_000);
    expect(ASSIST_LINE_MS).toBe(400);
  });
  it('partial words when asked (interimResults on); stopped mid-sentence keeps the words heard', async () => {
    type Made = { interimResults: boolean; onresult: ((e: unknown) => void) | null; onend: (() => void) | null };
    const made: Made[] = [];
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
    vi.stubGlobal('webkitSpeechRecognition', FakeSR);
    const p = createWebPlatform();
    const parts: string[] = [];
    const done = p.recognition!.listenAll!('zh-CN', { onPartial: (x) => parts.push(x) });
    // QA-63: the engine wrapper is a lazy chunk; the first start waits for it.
    await vi.waitFor(() => expect(made).toHaveLength(1));
    expect(made[0]!.interimResults).toBe(true);
    made[0]!.onresult!({ results: [Object.assign([{ transcript: '中央', confidence: 0 }], { isFinal: false })] });
    p.recognition!.stop();
    expect(await done).toEqual({ text: '中央', alternatives: [{ transcript: '中央', confidence: 0 }] });
    expect(parts).toEqual(['中央']);
    // A final result wins over the partial.
    const again = p.recognition!.listenAll!('zh-CN', { onPartial: () => {} });
    made[1]!.onresult!({ results: [Object.assign([{ transcript: '中', confidence: 0 }], { isFinal: false })] });
    made[1]!.onresult!({ results: [Object.assign([{ transcript: '中央医院', confidence: 0.9 }], { isFinal: true })] });
    made[1]!.onend!();
    expect((await again).text).toBe('中央医院');
  });
});
