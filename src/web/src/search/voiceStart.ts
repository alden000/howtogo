/**
 * 2.0.2 voice start in the tap (owner report: "the microphone permission option was never shown").
 *
 * Chrome (Android, installed PWA too) only shows its microphone prompt when `SpeechRecognition.start()` runs
 * inside the user's tap. 2.0 started listening in the Search screen's mount effect, after navigation and a
 * lazy chunk, so the prompt never came and the engine answered `not-allowed`. Now:
 *  - Home's voice hero calls `startVoice()` synchronously in its click handler (no `await` before `start()`),
 *    then navigates; the Search controller adopts that running session with `takeVoice()`;
 *  - `micPermission` follows `navigator.permissions.query({ name: 'microphone' })` where it exists. When the
 *    browser already says `denied`, nothing is started (no request loop) and the "how to allow" sheet shows.
 * Tiny on purpose: Home (the entry chunk) imports it.
 */
import { signal } from '@preact/signals';
import type { Heard, ListenOptions, RecognitionApi, VoiceStage } from '../platform/types';

export type MicPermission = 'granted' | 'denied' | 'prompt' | 'unknown';

/** Last known browser microphone permission ('unknown' when the Permissions API can't tell). */
export const micPermission = signal<MicPermission>('unknown');

let watching = false;
/** Reads (once) and follows the browser's microphone permission. Safe to call on every mount. */
export function watchMicPermission(nav: Navigator | undefined = typeof navigator !== 'undefined' ? navigator : undefined): void {
  if (watching || !nav?.permissions?.query) return;
  watching = true;
  nav.permissions
    .query({ name: 'microphone' as PermissionName })
    .then((st) => {
      const read = () => (micPermission.value = st.state === 'granted' || st.state === 'denied' || st.state === 'prompt' ? st.state : 'unknown');
      read();
      st.addEventListener?.('change', read);
    })
    // Firefox / older Safari: 'microphone' is not a known permission name.
    .catch(() => undefined);
}

/** Test seam. */
export function resetMicPermission(): void {
  watching = false;
  micPermission.value = 'unknown';
  pending = null;
}

export interface VoiceSession {
  lang: 'zh-CN' | 'en-SG';
  heard: Promise<Heard>;
  /** The adopter's partial-words callback (the last words so far are replayed at once). */
  onPartial(cb: (text: string) => void): void;
  /** 2.0.5: all the adopter's callbacks (words, level, stage); what already happened is replayed at once. */
  attach(o: ListenOptions): void;
}

let pending: VoiceSession | null = null;

export const speechLang = (lang: 'zh' | 'en'): 'zh-CN' | 'en-SG' => (lang === 'en' ? 'en-SG' : 'zh-CN');

/**
 * Starts listening NOW (call it straight from a click handler). Returns null when the browser already refused
 * the microphone: the caller shows the "how to allow" sheet instead of asking again.
 */
export function startVoice(mic: RecognitionApi, lang: 'zh' | 'en'): VoiceSession | null {
  if (micPermission.peek() === 'denied') return null;
  let cb: ListenOptions = {};
  let last = '';
  let level: number | null = null;
  const stages: VoiceStage[] = [];
  const tag = speechLang(lang);
  const relay: ListenOptions = {
    onPartial(t) {
      last = t;
      cb.onPartial?.(t);
    },
    onLevel(l) {
      level = l;
      cb.onLevel?.(l);
    },
    onStage(st) {
      stages.push(st);
      cb.onStage?.(st);
    },
  };
  const heard = mic.listenAll ? mic.listenAll(tag, relay) : mic.listen(tag).then((text) => ({ text, alternatives: [] }));
  // The adopter handles the outcome; never an unhandled rejection if nobody adopts it.
  heard.catch(() => undefined);
  const s: VoiceSession = {
    lang: tag,
    heard,
    onPartial(f) {
      s.attach({ onPartial: f });
    },
    attach(o) {
      cb = o;
      if (level !== null) o.onLevel?.(level);
      stages.forEach((st) => o.onStage?.(st));
      if (last) o.onPartial?.(last);
    },
  };
  pending = s;
  return s;
}

/** The session Home started in the tap (once), or null. */
export function takeVoice(): VoiceSession | null {
  const s = pending;
  pending = null;
  return s;
}
