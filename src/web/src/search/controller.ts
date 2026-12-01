/**
 * 2.0 search controller (M7 D3, AC 15–23, 26): wires the engine's pure `searchFlow` state machine to the
 * API client, speech recognition, the online signal and the stored recents/places, and exposes one view
 * model (`SearchScreenView`) for Home + Search (H2-listen, H2-voice, H2-list).
 *
 * Owns the I/O and timers the engine leaves to the UI:
 *  - typed: 300 ms debounce per keystroke (as 1.x), empty field → the "最近去过" section;
 *  - voice: `listenAll` with partial transcript, 8 s silence → voice_error no_speech, permission denied /
 *    no engine → typing with the mic hidden (AC 8), network → offline; 2.0.2: `start()` runs synchronously in
 *    the tap (or Home's tap session is adopted), and an already-refused mic is not asked again;
 *  - the 1.1 two-step search: layer 1 (`step: 1`), and when it says `assist` the full request; the
 *    "换个说法再找找…" line only after 400 ms; the client stops waiting after 10 s (1.2.1) and keeps layer 1;
 *  - offline: saved places + recents first (AC 23), back online → the last query again.
 * Framework-free (signals only), so it is unit-tested without a DOM; `useSearch.ts` is the Preact hook.
 */
import { computed, effect, signal, type ReadonlySignal } from '@preact/signals';
import type { Place } from '@howtogo/shared';
import {
  initialSearchState,
  reduceSearch,
  searchView,
  type PlateItem,
  type SearchEvent,
  type SearchMode as InputMode,
  type SearchResponse,
  type SearchState,
  type SearchView,
} from '@howtogo/shared/search-flow';
import type { Api, SearchResult, SearchResults } from '../api/types';
import type { ListenOptions, RecognitionApi } from '../platform/types';
import type { VoiceSession } from './voiceStart';
import type { RecentTrip, SavedPlaces } from '../state/store';
import type { SearchMode } from '../router/flow';
import { isApiError } from '../api/errors';

export const DEBOUNCE_MS = 300;
/** 6g.2 (b): the assist line shows only if the extra help still runs after this. */
export const ASSIST_LINE_MS = 400;
/** 1.2.1: the client stops waiting for the extra help after this and shows what it has. */
export const ASSIST_TIMEOUT_MS = 10_000;
/** AC 16: stop listening after this long without words. */
export const SILENCE_MS = 8_000;
/** H2-list empty field: up to 5 recent destinations (6d.9). */
export const RECENT_ROWS = 5;

/** A row of the "最近去过" / saved-places sections (plate fields, `zh` when it was stored, D4). */
export interface PlaceRow {
  key: string;
  zh?: string;
  en: string;
  /** Saved place label (诊所) for the offline saved section. */
  label?: string;
  place: Place;
}

export interface SearchScreenView extends SearchView {
  /** H2 mode (to / from / set-home / add stop / add place): picks the title and the confirm hero copy. */
  searchMode: SearchMode;
  /** Confirm hero: 对，去这里 (to) or 对，就是这里 (every saving / from mode). */
  confirmKey: 'go_here' | 'thats_it';
  /** Assist running AND the 400 ms grace passed: show "换个说法再找找…". */
  assistLine: boolean;
  /** Listening: the words so far. */
  partial: string;
  /** Typed, empty field (or offline): "最近去过" rows, newest first, each place once. */
  recentRows: PlaceRow[];
  /** Offline only: saved places first (Home, then My places). */
  savedRows: PlaceRow[];
  /** The text currently in the field (typed). */
  field: string;
  /**
   * 2.0.5 cloud voice while listening: `listen` (recording: 正在听… + level meter), `think` (the clip is being turned
   * into text: 正在想…), `again` (the server could not help; the browser's recognizer listens: 请再说一次).
   */
  voiceStage: VoiceStage;
  /** 2.0.5: recording level 0..1 (cloud voice only; `meter` false → no meter, e.g. Web Speech). */
  level: number;
  meter: boolean;
  /** 2.0.6: what they asked for (cloud voice, the server's clean `heard`), shown small as 你要找：…; '' otherwise. */
  asked: string;
  /** No result (Director ruling): 再说一次 / 打字找 / 输入邮区编号 / 问家人; empty otherwise. 说 is left out without a mic. */
  noneActions: NoneAction[];
}

export type NoneAction = 'say_again' | 'type' | 'postal' | 'ask_family';
export type VoiceStage = 'listen' | 'think' | 'again';

export interface SearchControllerDeps {
  api: Pick<Api, 'search'>;
  recognition?: RecognitionApi | undefined;
  lang: () => 'zh' | 'en';
  online: { readonly value: boolean };
  recents: () => readonly RecentTrip[];
  places: () => SavedPlaces;
  /** AC 26: remember the last input mode (settings.searchMode). */
  rememberMode?: (m: InputMode) => void;
  mode?: SearchMode;
  /** Start in this input mode (voice hero → 'voice'; 打字 / remembered typing → 'typed'). */
  input?: InputMode;
  timers?: { set: (fn: () => void, ms: number) => unknown; clear: (h: unknown) => void };
  /** 2.0.2: a listening session already started inside the Home tap (voiceStart.takeVoice), adopted once. */
  adopt?: () => VoiceSession | null;
  /** 2.0.2: the browser already refused the mic (Permissions API): don't ask again, show the denied state. */
  micDenied?: () => boolean;
}

export interface SearchController {
  state: ReadonlySignal<SearchState>;
  view: ReadonlySignal<SearchScreenView>;
  /** Raw engine event (tests / rare cases). */
  dispatch(e: SearchEvent): void;
  /** Tap the mic / voice hero / 再说一遍 / 说别的. */
  listen(): Promise<void>;
  /** 停止: end listening (words already heard are searched). */
  stopListening(): void;
  /** 打字 / 打字找 / 改一改 (keeps the heard text in the field). */
  type(): void;
  /** Field input (debounced search). */
  input(text: string): void;
  /** Enter / search button: search now. */
  submit(text?: string): void;
  /** 不是，看下一个. Returns true when the confirm moved to the next candidate (the hook pushes a history entry). */
  no(): boolean;
  /**
   * Engine `back` (confirm(i−1)). NOT used for the screen's Back: the Director ruled Back on voice confirm leaves
   * Search (useSearch.back). Kept for completeness / tests.
   */
  back(): boolean;
  /** 还有 N 个差不多的地方 / 看全部 N 个. */
  showList(): void;
  /** 再看 N 个. */
  more(): void;
  /** 再试一次 after an error. */
  retry(): void;
  /** 对，去这里 / a row tap: the chosen place (with `zh` when the plate had one), or null. */
  choose(index: number): Place | null;
  /** A recents / saved row tap. */
  chooseRow(row: PlaceRow): Place;
  dispose(): void;
}

const sameSpot = (a: Place, b: Place) => a.name === b.name && Math.abs(a.lat - b.lat) < 1e-5 && Math.abs(a.lng - b.lng) < 1e-5;

/** "最近去过": recent trips' destinations, newest first, each place once (6d.9), with the stored `zh`. */
export function recentRows(recents: readonly RecentTrip[], max = RECENT_ROWS): PlaceRow[] {
  const out: PlaceRow[] = [];
  for (const r of recents) {
    if (out.some((o) => sameSpot(o.place, r.to))) continue;
    out.push({ key: `r${out.length}`, en: r.to.name, ...(r.to.zh ? { zh: r.to.zh } : {}), place: r.to });
    if (out.length >= max) break;
  }
  return out;
}

/** Offline: Home first, then My places (label as the large line, like the Home rows). */
export function savedRows(p: SavedPlaces): PlaceRow[] {
  const out: PlaceRow[] = [];
  if (p.home) out.push({ key: 'home', en: p.home.name, ...(p.home.zh ? { zh: p.home.zh } : {}), label: 'home', place: p.home });
  p.others.forEach((o, i) => out.push({ key: `p${i}`, en: o.name, ...(o.zh ? { zh: o.zh } : {}), label: o.label, place: o }));
  return out;
}

/** The 1.x array-with-flags answer → the engine's response body. */
export function toResponse(r: SearchResults): SearchResponse {
  const body: SearchResponse = { results: [...r] };
  if (r.didYouMean) body.didYouMean = true;
  if (r.usedAlternative) body.usedAlternative = r.usedAlternative;
  if (r.alias) body.alias = r.alias;
  if (r.guess) body.guess = r.guess;
  if (r.assist) body.assist = true;
  return body;
}

/** A result row → the Place stored in the plan / places / recents (zh kept for the offline plate, D4). */
export function toPlace(r: SearchResult): Place {
  const p: Place = { name: r.name, lat: r.lat, lng: r.lng };
  if (r.address) p.address = r.address;
  if (r.postal) p.postal = r.postal;
  if (r.zh) p.zh = r.zh;
  return p;
}

/** Recognition rejection → engine voice error (6g.4 mapping, as 1.x `voiceError`). */
export function voiceErrorKind(e: unknown): 'denied' | 'error' | 'offline' {
  const code = e instanceof Error ? e.message : String(e);
  if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture') return 'denied';
  if (code === 'network') return 'offline';
  return 'error';
}

export function createSearchController(d: SearchControllerDeps): SearchController {
  const T = d.timers ?? { set: (fn: () => void, ms: number) => setTimeout(fn, ms), clear: (h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>) };
  const mic = d.recognition;
  const searchMode: SearchMode = d.mode ?? 'to';
  const state = signal<SearchState>({ ...initialSearchState(d.input ?? 'voice', !!mic), offline: !d.online.value });
  const assistLine = signal(false);
  const partial = signal('');
  const field = signal('');
  const voiceStage = signal<VoiceStage>('listen');
  const level = signal(0);
  const meter = signal(false);
  const asked = signal('');
  let alternatives: { text: string; list: string[] } | null = null;
  let ctrl: AbortController | null = null;
  let debounce: unknown = null;
  let silence: unknown = null;
  const timers = new Set<unknown>();
  let userStopped = false;
  /** 2.0.5: the query the last cloud `asked` belongs to (a typed change or another listen clears it). */
  let heardQuery = '';
  let disposed = false;

  const dispatch = (e: SearchEvent) => {
    state.value = reduceSearch(state.peek(), e);
  };
  const later = (fn: () => void, ms: number) => {
    const h = T.set(() => {
      timers.delete(h);
      fn();
    }, ms);
    timers.add(h);
    return h;
  };
  const cancel = () => {
    ctrl?.abort();
    ctrl = null;
    timers.forEach((h) => T.clear(h));
    timers.clear();
    assistLine.value = false;
  };

  /** Runs the API for the query the engine just started (state.seq). */
  const run = () => {
    const s = state.peek();
    if (s.phase !== 'searching') return;
    cancel();
    const seq = s.seq;
    const text = s.query.slice(0, 100);
    const c = new AbortController();
    ctrl = c;
    const alts = alternatives?.text === s.query ? alternatives.list : [];
    const base = alts.length ? { alternatives: alts } : {};
    d.api
      .search(text, c.signal, { ...base, step: 1 })
      .then((first) => {
        if (c.signal.aborted) return;
        dispatch({ type: 'response', seq, body: toResponse(first), step: 1 });
        if (state.peek().phase !== 'assist') return;
        // Layer 2: the full request; the line after 400 ms; stop waiting after 10 s (keeps layer 1).
        const help = new AbortController();
        c.signal.addEventListener('abort', () => help.abort());
        later(() => {
          if (!help.signal.aborted && state.peek().phase === 'assist') assistLine.value = true;
        }, ASSIST_LINE_MS);
        later(() => help.abort(), ASSIST_TIMEOUT_MS);
        d.api
          .search(text, help.signal, base)
          .then((full) => {
            if (c.signal.aborted) return;
            assistLine.value = false;
            dispatch({ type: 'response', seq, body: toResponse(full.length >= first.length ? full : first), step: 2 });
          })
          .catch(() => {
            if (c.signal.aborted) return;
            assistLine.value = false;
            dispatch({ type: 'failed', seq, offline: false });
          });
      })
      .catch((e) => {
        if (c.signal.aborted) return;
        dispatch({ type: 'failed', seq, offline: isApiError(e) && e.kind === 'offline' });
      });
  };

  const clearSilence = () => {
    if (silence !== null) T.clear(silence);
    silence = null;
  };
  const armSilence = () => {
    clearSilence();
    silence = T.set(() => {
      silence = null;
      if (state.peek().phase !== 'listening') return;
      userStopped = true;
      mic?.stop();
      dispatch({ type: 'voice_error', kind: 'no_speech' });
    }, SILENCE_MS);
  };

  // Offline / online follow the device (AC 23); back online re-runs the last query.
  const stopOnline = effect(() => {
    const on = d.online.value;
    const s = state.peek();
    if (!on && !s.offline) {
      cancel();
      dispatch({ type: 'offline' });
    } else if (on && s.offline) {
      const wasOffline = s.phase === 'offline' && !!s.query && !s.results.length;
      dispatch({ type: 'online' });
      if (wasOffline) {
        dispatch(s.mode === 'voice' ? { type: 'heard', text: s.query } : { type: 'submit', text: s.query });
        run();
      }
    }
  });

  const view = computed<SearchScreenView>(() => {
    const s = state.value;
    const v = searchView(s);
    const showRecents = (s.mode === 'typed' && !s.query) || s.offline;
    return {
      ...v,
      searchMode,
      confirmKey: searchMode === 'to' ? 'go_here' : 'thats_it',
      assistLine: assistLine.value && s.phase === 'assist',
      partial: partial.value,
      recentRows: showRecents ? recentRows(d.recents()) : [],
      savedRows: s.offline ? savedRows(d.places()) : [],
      field: field.value,
      voiceStage: voiceStage.value,
      level: level.value,
      meter: meter.value,
      asked: s.mode === 'voice' && asked.value && s.query === heardQuery ? asked.value : '',
      noneActions: s.phase === 'none' ? ((s.micAvailable ? ['say_again', 'type', 'postal', 'ask_family'] : ['type', 'postal', 'ask_family']) as NoneAction[]) : [],
    };
  });

  const c: SearchController = {
    state,
    view,
    dispatch,
    async listen() {
      if (state.peek().phase === 'listening') return c.stopListening();
      cancel();
      partial.value = '';
      asked.value = '';
      voiceStage.value = 'listen';
      level.value = 0;
      meter.value = false;
      dispatch({ type: 'listen' });
      if (state.peek().phase !== 'listening' || !mic) return;
      const pre = d.adopt?.() ?? null;
      // Never loop permission requests: a refused mic goes straight to the "how to allow" state.
      if (!pre && d.micDenied?.()) return dispatch({ type: 'voice_error', kind: 'denied' });
      userStopped = false;
      armSilence();
      try {
        const speechLang = d.lang() === 'en' ? 'en-SG' : 'zh-CN';
        const onPartial = (t: string) => {
          partial.value = t;
          armSilence();
        };
        // 2.0.5 cloud voice: the recorder times itself (VAD, 12 s max), so the 8 s timer stands down once it reports
        // a level; it comes back only when the browser's recognizer takes over (`again`).
        const events: ListenOptions = {
          onPartial,
          onLevel(l) {
            if (!meter.peek()) clearSilence();
            meter.value = true;
            level.value = l;
          },
          onStage(st) {
            if (st === 'speaking') return;
            voiceStage.value = st === 'thinking' ? 'think' : 'again';
            level.value = 0;
            if (st === 'again') {
              meter.value = false;
              armSilence();
            } else clearSilence();
          },
        };
        // 2.0.2: start() must run inside the tap (Chrome's mic prompt needs it): no `await` before this call.
        if (pre) pre.attach(events);
        const got = pre
          ? await pre.heard
          : mic.listenAll
            ? await mic.listenAll(speechLang, events)
            : { text: await mic.listen(speechLang), alternatives: [] };
        clearSilence();
        if (disposed || state.peek().phase !== 'listening') return;
        const text = got.text.trim();
        if (!text) {
          // Stop with nothing heard → back to the prompt; silence → "没听到声音".
          return dispatch(userStopped ? { type: 'reset' } : { type: 'voice_error', kind: 'no_speech' });
        }
        alternatives = { text, list: got.alternatives.map((a) => a.transcript).filter((x) => x && x !== text) };
        asked.value = got.asked ?? '';
        heardQuery = text;
        field.value = text;
        d.rememberMode?.('voice');
        dispatch({ type: 'heard', text });
        run();
      } catch (e) {
        clearSilence();
        if (disposed || state.peek().phase !== 'listening') return;
        const k = voiceErrorKind(e);
        if (k === 'offline') return dispatch({ type: 'offline' });
        dispatch({ type: 'voice_error', kind: k === 'denied' ? 'denied' : 'error' });
      }
    },
    stopListening() {
      userStopped = true;
      mic?.stop();
    },
    type() {
      if (state.peek().phase === 'listening') c.stopListening();
      const q = state.peek().query;
      if (q && !field.peek()) field.value = q;
      dispatch({ type: 'type' });
    },
    input(text) {
      field.value = text;
      if (debounce !== null) T.clear(debounce);
      debounce = T.set(() => {
        debounce = null;
        c.submit(text);
      }, DEBOUNCE_MS);
    },
    submit(text = field.peek()) {
      if (debounce !== null) T.clear(debounce);
      debounce = null;
      field.value = text;
      cancel();
      if (text.trim()) d.rememberMode?.('typed');
      dispatch({ type: 'submit', text });
      run();
    },
    no() {
      const before = state.peek().cursor;
      dispatch({ type: 'no' });
      const s = state.peek();
      return !s.list && s.cursor > before;
    },
    back() {
      const before = state.peek().cursor;
      dispatch({ type: 'back' });
      return state.peek().cursor < before;
    },
    showList: () => dispatch({ type: 'show_list' }),
    more: () => dispatch({ type: 'more' }),
    retry() {
      const s = state.peek();
      if (!s.query) return;
      dispatch(s.mode === 'voice' ? { type: 'heard', text: s.query } : { type: 'submit', text: s.query });
      run();
    },
    choose(index) {
      const r = state.peek().results[index];
      return r ? toPlace(r as SearchResult) : null;
    },
    chooseRow: (row) => row.place,
    dispose() {
      disposed = true;
      cancel();
      clearSilence();
      if (debounce !== null) T.clear(debounce);
      if (state.peek().phase === 'listening') mic?.stop();
      stopOnline();
    },
  };
  return c;
}

export type { PlateItem };
