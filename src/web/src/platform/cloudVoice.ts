/**
 * 2.0.5 multilingual voice. The browser's Web Speech recognizer hears one language (zh-CN or en-SG), so English said
 * in a Chinese profile came out as Chinese characters. Now the mic records a short clip (MediaRecorder) and the
 * Worker turns it into text (Whisper, any language or a mix) and then into place searches (Claude): `/api/voice`.
 *
 *  - getUserMedia() runs synchronously in the tap (Chrome's mic prompt; the "how to allow" sheet on a refusal);
 *  - a live level (AnalyserNode RMS) feeds the meter; recording stops after ~1.2 s of quiet once speech was heard,
 *    at 12 s, or when the user taps (`vadStep`, pure);
 *  - offline, or after the server said no (429 / 5xx / daily cap / timeout): the Web Speech recognizer listens
 *    instead (and for a while after that, so a resting server is not asked again each tap).
 * The clip goes only to the app's own Worker and is never stored. In the entry (Home starts it in the tap): keep small.
 */
import { isApiError } from '../api/errors';
import type { VoiceAnswer } from '../api/types';
import type { Heard, ListenOptions, RecognitionApi } from './types';

export const VAD = {
  /** Quiet this long after speech → stop. */
  silenceMs: 1200,
  /** Hard stop. */
  maxMs: 12_000,
  /** No speech at all this long → stop without sending anything ("没听到声音"). */
  noSpeechMs: 8_000,
  /** This much loud time (summed) counts as speech, so a click or a bump does not. */
  speechMs: 200,
  /** RMS floor for "loud" (float samples −1..1); raised to 2.5 × the room's noise level in noisy places … */
  minRms: 0.02,
  /** … but never above this (a calibration taken while someone already talks must not hide their voice). */
  maxRms: 0.06,
  /** The first frames only measure the room (people start talking a moment after the tap). */
  calibrateMs: 300,
};

export interface VadState {
  start: number;
  last: number;
  loudMs: number;
  lastLoud: number;
  speech: boolean;
  floor: number;
}

export type VadDecision = 'go' | 'stop' | 'nothing';

export const vadInit = (now: number): VadState => ({ start: now, last: now, loudMs: 0, lastLoud: now, speech: false, floor: 0 });

/** One analyser frame: the next state and whether to keep recording, stop (and send) or give up (nothing said). */
export function vadStep(s: VadState, rms: number, now: number, cfg = VAD): { s: VadState; d: VadDecision } {
  const dt = Math.max(0, now - s.last);
  const calibrating = now - s.start <= cfg.calibrateMs;
  const loud = !calibrating && rms >= Math.max(cfg.minRms, Math.min(cfg.maxRms, s.floor * 2.5));
  // Room level: the calibration frames, then quiet frames slowly (never loud ones).
  const floor = loud ? s.floor : s.floor === 0 ? rms : s.floor * (calibrating ? 0.5 : 0.95) + rms * (calibrating ? 0.5 : 0.05);
  const loudMs = loud ? s.loudMs + dt : s.loudMs;
  const n: VadState = { start: s.start, last: now, loudMs, lastLoud: loud ? now : s.lastLoud, speech: s.speech || loudMs >= cfg.speechMs, floor };
  if (now - s.start >= cfg.maxMs) return { s: n, d: n.speech ? 'stop' : 'nothing' };
  if (n.speech && now - n.lastLoud >= cfg.silenceMs) return { s: n, d: 'stop' };
  if (!n.speech && now - s.start >= cfg.noSpeechMs) return { s: n, d: 'nothing' };
  return { s: n, d: 'go' };
}

/** RMS of float samples. */
export function rmsOf(buf: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) sum += buf[i]! * buf[i]!;
  return buf.length ? Math.sqrt(sum / buf.length) : 0;
}

/** The server answer → what the search controller gets (first query = the search, the rest = alternatives). */
export function heardOf(a: VoiceAnswer): Heard {
  if (!a.said || !a.queries.length) return { text: '', alternatives: [] };
  return { text: a.queries[0]!, alternatives: a.queries.slice(0, 3).map((transcript) => ({ transcript, confidence: 0 })), asked: a.heard || a.said };
}

/**
 * How long to use the browser's recognizer instead after a failed upload (ms), or null when the Web Speech
 * fallback should not take over (a clip problem, not a server one).
 */
export function cooldownFor(e: unknown): number | null {
  if (!isApiError(e)) return 120_000;
  if (e.status === 429) return e.code === 'voice_cap' ? 3_600_000 : Math.max(60, e.retryAfterS ?? 60) * 1000;
  if (e.status >= 500 || e.kind === 'timeout' || e.kind === 'network' || e.kind === 'offline' || e.kind === 'parse') return 120_000;
  return null;
}

/** MediaRecorder + getUserMedia + an AudioContext exist (the mic can record here). */
export function canRecord(g: typeof globalThis = globalThis): boolean {
  const w = g as unknown as { MediaRecorder?: unknown; AudioContext?: unknown; webkitAudioContext?: unknown; navigator?: Navigator };
  return typeof w.MediaRecorder === 'function' && !!w.navigator?.mediaDevices?.getUserMedia && !!(w.AudioContext || w.webkitAudioContext);
}

/** localStorage key (prefixed `howtogo.`) of the 2.0.5-rc.2 opt-in. */
export const VOICE_OPT_IN_KEY = 'voice.whisper';

/**
 * 2.0.5-rc.2 (Director): the recorded-clip path is opt-in while the owner hear-tests it on production.
 * `?voice=whisper` turns it on (remembered on this phone), `?voice=web` turns it off; otherwise the stored choice.
 * Off = today's Web Speech path, unchanged. (`voice=1` is Search's own route flag and is ignored here.)
 */
export function voiceOptIn(q: URLSearchParams, kv: { get(k: string): string | null; set(k: string, v: string): void; remove(k: string): void }): boolean {
  const v = q.get('voice');
  if (v === 'whisper') kv.set(VOICE_OPT_IN_KEY, '1');
  else if (v === 'web') kv.remove(VOICE_OPT_IN_KEY);
  return kv.get(VOICE_OPT_IN_KEY) === '1';
}

const MIMES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];

export interface CloudVoiceDeps {
  post: (audio: Blob, signal?: AbortSignal) => Promise<VoiceAnswer>;
  /** The Web Speech recognizer (absent on browsers without one). */
  fallback?: RecognitionApi | undefined;
  online: () => boolean;
  now?: () => number;
}

export function makeCloudRecognition(d: CloudVoiceDeps): RecognitionApi {
  const now = d.now ?? Date.now;
  let restUntil = 0;
  let stopCur: (() => void) | null = null;

  const viaFallback = (lang: 'zh-CN' | 'en-SG', opts?: ListenOptions): Promise<Heard> => {
    const f = d.fallback!;
    const o = opts?.onPartial ? { onPartial: opts.onPartial } : undefined;
    return f.listenAll ? f.listenAll(lang, o) : f.listen(lang).then((text) => ({ text, alternatives: [] }));
  };

  const record = (lang: 'zh-CN' | 'en-SG', opts?: ListenOptions): Promise<Heard> =>
    new Promise<Heard>((resolve, reject) => {
      const g = globalThis as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
      let userStop = false;
      let done = false;
      let stream: MediaStream | null = null;
      let rec: MediaRecorder | null = null;
      let ac: AudioContext | null = null;
      let tick: ReturnType<typeof setInterval> | null = null;
      let vad = vadInit(now());
      const chunks: Blob[] = [];
      const release = () => {
        if (tick !== null) clearInterval(tick);
        tick = null;
        stream?.getTracks().forEach((t) => t.stop());
        void ac?.close().catch(() => undefined);
        if (stopCur === end) stopCur = null;
      };
      const send = (blob: Blob) => {
        opts?.onStage?.('thinking');
        d.post(blob).then(
          (a) => resolve(heardOf(a)),
          (e) => {
            const rest = cooldownFor(e);
            if (rest !== null) restUntil = now() + rest;
            if (rest !== null && d.fallback) {
              opts?.onStage?.('again');
              viaFallback(lang, opts).then(resolve, reject);
            } else reject(new Error(isApiError(e) && (e.kind === 'offline' || e.kind === 'network') ? 'network' : 'error'));
          },
        );
      };
      /** `send`: upload what was recorded; otherwise resolve with nothing heard. */
      function end(sendIt = true) {
        if (done) return;
        done = true;
        const r = rec;
        if (!r || r.state === 'inactive' || !sendIt) {
          release();
          return resolve({ text: '', alternatives: [] });
        }
        r.onstop = () => {
          release();
          const blob = new Blob(chunks, { type: r.mimeType || 'audio/webm' });
          if (blob.size < 200) return resolve({ text: '', alternatives: [] });
          send(blob);
        };
        r.stop();
      }
      stopCur = () => {
        userStop = true;
        // A tap before any speech still sends what was recorded (soft voices); Whisper's own VAD drops silence.
        end(now() - vad.start >= 500);
      };
      navigator.mediaDevices
        // 2.0.2 rule: this call is synchronous in the tap (no await before it).
        .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } })
        .then(
          (s) => {
            stream = s;
            if (done || userStop) return release();
            const MR = MediaRecorder;
            const mimeType = MIMES.find((m) => MR.isTypeSupported?.(m));
            rec = new MR(s, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32_000 });
            rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
            rec.start(250);
            const Ctx = g.AudioContext ?? g.webkitAudioContext!;
            ac = new Ctx();
            const an = ac.createAnalyser();
            an.fftSize = 1024;
            ac.createMediaStreamSource(s).connect(an);
            const buf = new Float32Array(an.fftSize);
            vad = vadInit(now());
            let spoke = false;
            tick = setInterval(() => {
              an.getFloatTimeDomainData(buf);
              const rms = rmsOf(buf);
              opts?.onLevel?.(Math.min(1, rms * 8));
              const r = vadStep(vad, rms, now());
              vad = r.s;
              if (vad.speech && !spoke) {
                spoke = true;
                opts?.onStage?.('speaking');
              }
              if (r.d !== 'go') end(r.d === 'stop');
            }, 66);
          },
          (e: { name?: string }) => {
            done = true;
            release();
            // Same codes as Web Speech, so the controller shows the same "how to allow" sheet.
            reject(new Error(e?.name === 'NotAllowedError' || e?.name === 'SecurityError' ? 'not-allowed' : 'audio-capture'));
          },
        );
    });

  const listenAll = (lang: 'zh-CN' | 'en-SG', opts?: ListenOptions): Promise<Heard> => {
    stopCur?.();
    if (d.fallback && (!d.online() || now() < restUntil)) return viaFallback(lang, opts);
    if (!d.online()) return Promise.reject(new Error('network'));
    return record(lang, opts);
  };

  return {
    listen: (lang) => listenAll(lang).then((h) => h.text),
    listenAll,
    prepare: () => d.fallback?.prepare?.(),
    stop() {
      if (stopCur) stopCur();
      else d.fallback?.stop();
    },
  };
}
