/**
 * 2.0 search flow (M7 D3, AC 16–23): one pure state machine for Home and Search, from speech / typing and
 * `/api/search` answers to a view model.
 *
 *   idle ─listen─▶ listening ─heard─▶ searching ─response─▶ results
 *                  └ voice_error(no_speech|error) ─▶ [再说一遍 | 打字]; denied/unsupported ─▶ typing (mic off)
 *   idle ─type──▶ typing ─submit─▶ searching ─response─▶ results
 *   results, voice: confirm(i) one at a time; "不是" → confirm(i+1); after the 3rd "不是" (or on the last
 *                   candidate if fewer) → list of all (≤ 10) with 说别的 / 打字. "还有 N 个" → list.
 *   results, typed: list, 3 rows visible, "再看 N 个" reveals ≤ 10.
 *   none / assist (step=1 said assist) / offline / error.
 *
 * Responses carry the `seq` of the query they answer; stale answers are ignored. No I/O, no timers
 * (the UI owns the 8 s silence timer and the 10 s assist wait and sends the events).
 * Lazy-load with the search screen (`@howtogo/shared/search-flow`).
 */

export type SearchMode = 'voice' | 'typed';
export type SearchVia = 'direct' | 'alias' | 'ai' | 'fuzzy';
export type VoiceErrorKind = 'no_speech' | 'error' | 'denied' | 'unsupported';

/** One `/api/search` row (2.0 adds `zh` + `zhSource`). */
export interface SearchResult {
  name: string;
  address?: string;
  postal?: string;
  lat: number;
  lng: number;
  via?: SearchVia;
  zh?: string;
  zhSource?: 'station' | 'zhdb' | 'alias';
}

export interface SearchSuggestion {
  zh?: string;
  en: string;
  kind: 'same_sound' | 'near_sound' | 'lookalike' | 'spelling';
}

/** `/api/search` body (src/worker/API.md). */
export interface SearchResponse {
  results: SearchResult[];
  didYouMean?: boolean;
  usedAlternative?: string;
  alias?: { zh?: string; en: string };
  guess?: string;
  suggestions?: SearchSuggestion[];
  assist?: boolean;
  sample?: boolean;
}

export type SearchEvent =
  | { type: 'listen' }
  /** Speech ended with text: starts a voice query (new `seq`). */
  | { type: 'heard'; text: string }
  | { type: 'voice_error'; kind: VoiceErrorKind }
  | { type: 'type' }
  /** Typed submit: starts a typed query (new `seq`). */
  | { type: 'submit'; text: string }
  /** `step: 1` = the layer-1 answer of the 1.1 two-step; default 2 = the full answer. */
  | { type: 'response'; seq: number; body: SearchResponse; step?: 1 | 2 }
  | { type: 'failed'; seq: number; offline: boolean }
  | { type: 'offline' }
  | { type: 'online' }
  /** Voice confirm: 不是，看下一个. */
  | { type: 'no' }
  /** Back inside the flow: confirm(i>1) → confirm(i−1). At confirm(1) / the list nothing changes: the UI leaves (AC 59). */
  | { type: 'back' }
  /** "还有 N 个差不多的地方" tapped → the list. */
  | { type: 'show_list' }
  /** Typed list: 再看 N 个. */
  | { type: 'more' }
  | { type: 'reset' };

export type SearchPhase = 'idle' | 'listening' | 'voice_error' | 'typing' | 'searching' | 'assist' | 'results' | 'none' | 'offline' | 'error';

export interface SearchState {
  seq: number;
  phase: SearchPhase;
  mode: SearchMode;
  /** False after STT was denied / is unsupported (mic hidden, AC 8). */
  micAvailable: boolean;
  voiceError?: VoiceErrorKind;
  query: string;
  results: SearchResult[];
  body?: SearchResponse;
  /** Voice confirm index (0-based). */
  cursor: number;
  /** Number of "不是" so far. */
  noCount: number;
  /** Showing the list (typed always; voice after 3 "不是" or "还有 N 个"). */
  list: boolean;
  /** Typed list: 再看 N 个 pressed. */
  expanded: boolean;
  offline: boolean;
}

export const initialSearchState = (mode: SearchMode = 'voice', micAvailable = true): SearchState => ({
  seq: 0,
  phase: 'idle',
  mode: micAvailable ? mode : 'typed',
  micAvailable,
  query: '',
  results: [],
  cursor: 0,
  noCount: 0,
  list: false,
  expanded: false,
  offline: false,
});

/** D3: rows visible in a list before 再看 N 个; max results; "不是" before the list. */
export const LIST_ROWS = 3;
export const MAX_RESULTS = 10;
export const NOS_BEFORE_LIST = 3;

function startQuery(s: SearchState, text: string, mode: SearchMode): SearchState {
  const query = text.trim();
  const base: SearchState = { ...s, seq: s.seq + 1, mode, query, results: [], body: undefined, cursor: 0, noCount: 0, list: mode === 'typed', expanded: false, voiceError: undefined };
  if (!query) return { ...base, phase: mode === 'typed' ? 'typing' : 'idle' };
  return { ...base, phase: s.offline ? 'offline' : 'searching' };
}

export function reduceSearch(s: SearchState, e: SearchEvent): SearchState {
  switch (e.type) {
    case 'listen':
      if (!s.micAvailable) return { ...s, phase: 'typing', mode: 'typed' };
      return { ...s, phase: s.offline ? 'offline' : 'listening', mode: 'voice', voiceError: undefined };
    case 'heard':
      return startQuery(s, e.text, 'voice');
    case 'voice_error':
      if (e.kind === 'denied' || e.kind === 'unsupported') return { ...s, phase: 'typing', mode: 'typed', micAvailable: false, voiceError: e.kind };
      return { ...s, phase: 'voice_error', voiceError: e.kind };
    case 'type':
      return { ...s, phase: 'typing', mode: 'typed', voiceError: undefined };
    case 'submit':
      return startQuery(s, e.text, 'typed');
    case 'response': {
      if (e.seq !== s.seq || (s.phase !== 'searching' && s.phase !== 'assist')) return s;
      const results = (Array.isArray(e.body.results) ? e.body.results : []).slice(0, MAX_RESULTS);
      const pending = e.step === 1 && e.body.assist === true && results.length < 2;
      const phase: SearchPhase = pending ? 'assist' : results.length ? 'results' : 'none';
      return { ...s, phase, results, body: e.body, cursor: 0, noCount: 0, list: s.mode === 'typed', expanded: false };
    }
    case 'failed':
      if (e.seq !== s.seq) return s;
      // A failed assist request keeps the layer-1 answer (1.1: plain results, no error).
      if (s.phase === 'assist') return { ...s, phase: s.results.length ? 'results' : 'none', offline: s.offline || e.offline };
      if (s.phase !== 'searching') return s;
      return { ...s, phase: e.offline ? 'offline' : 'error', offline: s.offline || e.offline };
    case 'offline':
      return { ...s, offline: true, phase: ['searching', 'assist', 'listening'].includes(s.phase) ? 'offline' : s.phase };
    case 'online':
      if (s.phase !== 'offline') return { ...s, offline: false };
      return { ...s, offline: false, phase: s.results.length ? 'results' : 'idle' };
    case 'no': {
      if ((s.phase !== 'results' && s.phase !== 'assist') || s.list || s.mode !== 'voice') return s;
      const noCount = s.noCount + 1;
      const last = s.cursor + 1 >= s.results.length;
      if (noCount >= NOS_BEFORE_LIST || last) return { ...s, noCount, list: true };
      return { ...s, noCount, cursor: s.cursor + 1 };
    }
    case 'back':
      if (s.mode === 'voice' && !s.list && s.cursor > 0) return { ...s, cursor: s.cursor - 1 };
      return s;
    case 'show_list':
      return s.results.length ? { ...s, list: true } : s;
    case 'more':
      return s.list ? { ...s, expanded: true } : s;
    case 'reset':
      return { ...initialSearchState(s.mode, s.micAvailable), seq: s.seq + 1, offline: s.offline };
  }
}

/** One bilingual plate row (D4): zh large when known, the English sign name, the hint parts. */
export interface PlateItem {
  /** Index into the results (stable key; what the UI passes on "对，去这里" / row tap). */
  index: number;
  zh?: string;
  en: string;
  /** Road from the address, never the full address (D4 hint "在 {road}"). */
  road?: string;
  /** 6 digits only. */
  postal?: string;
  lat: number;
  lng: number;
  via?: SearchVia;
}

/** Copy keys (Creative/PM own the strings). */
export type SearchPrompt =
  | 'ask' // idle: "按这里，说你要去哪里"
  | 'listening' // "说完了就停一下"
  | 'voice_error' // "没听清楚" + 再说一遍 / 打字
  | 'typing'
  | 'searching'
  | 'assist' // "换个说法再找找…"
  | 'is_this_it' // voice confirm: "是这里吗？"
  | 'did_you_mean' // voice confirm or list header: "你是不是要找…？"
  | 'pick_one' // list: "是哪一个？"
  | 'none' // no result: 说出来 / 打字 / 输入邮区编号 / 问家人
  | 'offline' // "没有网络，可以选以前去过的地方"
  | 'error';

export interface SearchView {
  phase: SearchPhase;
  mode: SearchMode;
  prompt: SearchPrompt;
  query: string;
  micAvailable: boolean;
  voiceError?: VoiceErrorKind;
  /** "confirm" = one candidate card; "list" = rows; "none" = nothing to show. */
  layout: 'confirm' | 'list' | 'none';
  /** confirm: the candidate. */
  candidate?: PlateItem;
  /** confirm: 1-based position; total results. */
  position: number;
  total: number;
  /** confirm: "还有 N 个差不多的地方" (other candidates; tappable → show_list). */
  others: number;
  /** confirm: back stays inside the flow (confirm(i>1)). */
  canBack: boolean;
  /** list: rows to draw (3, or ≤ 10 once expanded / in the voice list). */
  rows: PlateItem[];
  /** list: "再看 N 个" count (0 = no button). */
  more: number;
  /** list reached from voice: offer 说别的 / 打字. */
  offerRetry: boolean;
  didYouMean: boolean;
  suggestions: SearchSuggestion[];
  /** "你说：“…”" — the speech alternative that found the places, else the heard text. */
  heard?: string;
  alias?: { zh?: string; en: string };
  guess?: string;
  offline: boolean;
  sample: boolean;
}

/** "11 Jalan Tan Tock Seng Singapore 308433" → "Jalan Tan Tock Seng" (road only, never the full address). */
export function roadFromAddress(address: string | undefined, name?: string): string | undefined {
  if (!address) return undefined;
  let a = address.replace(/\s*\bSingapore\s+\d{6}\b/i, '').trim();
  if (name && a.toLowerCase().endsWith(` ${name.toLowerCase()}`)) a = a.slice(0, -name.length).trim();
  const m = /^(?:blk\s+)?\d+[a-z]?\s+(.+)$/i.exec(a);
  if (!m) return undefined;
  const road = m[1]!.trim();
  return road && road.length <= 60 ? road : undefined;
}

function plate(r: SearchResult, index: number): PlateItem {
  const p: PlateItem = { index, en: r.name, lat: r.lat, lng: r.lng };
  if (r.zh) p.zh = r.zh;
  const road = roadFromAddress(r.address, r.name);
  if (road) p.road = road;
  if (r.postal && /^\d{6}$/.test(r.postal)) p.postal = r.postal;
  if (r.via) p.via = r.via;
  return p;
}

const PROMPT: Record<SearchPhase, SearchPrompt> = {
  idle: 'ask', listening: 'listening', voice_error: 'voice_error', typing: 'typing', searching: 'searching',
  assist: 'assist', results: 'pick_one', none: 'none', offline: 'offline', error: 'error',
};

export function searchView(s: SearchState): SearchView {
  const b = s.body;
  const total = s.results.length;
  const didYouMean = !!b?.didYouMean || s.results.some((r) => r.via === 'fuzzy');
  const v: SearchView = {
    phase: s.phase,
    mode: s.mode,
    prompt: PROMPT[s.phase],
    query: s.query,
    micAvailable: s.micAvailable,
    layout: 'none',
    position: 0,
    total,
    others: 0,
    canBack: false,
    rows: [],
    more: 0,
    offerRetry: false,
    didYouMean,
    suggestions: b?.suggestions ?? [],
    offline: s.offline,
    sample: !!b?.sample,
  };
  if (s.voiceError) v.voiceError = s.voiceError;
  if (s.mode === 'voice' && s.query) v.heard = b?.usedAlternative ?? s.query;
  if (b?.alias) v.alias = b.alias;
  if (b?.guess) v.guess = b.guess;

  if (total > 0 && (s.phase === 'results' || s.phase === 'assist' || s.phase === 'offline')) {
    if (s.list) {
      v.layout = 'list';
      const voiceList = s.mode === 'voice';
      v.rows = s.results.slice(0, voiceList || s.expanded ? MAX_RESULTS : LIST_ROWS).map(plate);
      v.more = total - v.rows.length;
      v.offerRetry = voiceList;
    } else {
      v.layout = 'confirm';
      const i = Math.min(s.cursor, total - 1);
      v.candidate = plate(s.results[i]!, i);
      v.position = i + 1;
      v.others = total - 1;
      v.canBack = i > 0;
    }
  }
  if (s.phase === 'results') v.prompt = didYouMean ? 'did_you_mean' : v.layout === 'confirm' ? 'is_this_it' : 'pick_one';
  return v;
}
