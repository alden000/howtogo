/**
 * 2.0.5 multilingual voice search: `POST /api/voice` (body = the MediaRecorder clip, webm/opus or mp4/aac).
 *
 *   clip ─► Whisper (Workers AI, no language forced) ─► Traditional → Simplified ─► Claude (aiVoice: KV cache,
 *   AI_DAILY_CAP) ─► { said, heard, lang, queries }
 *
 * Privacy: the audio is only held in memory for the Whisper call. It is never stored and never logged; the
 * transcript is never logged either (log lines are one redacted word: `voice <reason>`).
 * Cost/abuse: ≤ 512 KB (413), per-IP 10/min (LIMITS.voice, 429), VOICE_DAILY_CAP clips per Singapore day (429
 * `voice_cap`). Claude over its cap / failing still answers with `queries: [said]` and `heard: said`.
 * Fixture mode, or no AI binding (local dev, tests): a canned answer, so dev-e2e stays hermetic.
 */
import { sgDay } from "@howtogo/shared/telemetry";
import type { Env } from "./env";
import { aiVoice, VOICE_HEARD_MAX, VOICE_MAX_QUERIES, VOICE_MAX_TEXT, type VoiceAiResult } from "./ai";
import { fixtureMode } from "./fixtures";
import { errorResponse, json } from "./http";
import { checkLimit } from "./ratelimit";
import { toSimplified } from "./t2s";

export const WHISPER_MODEL = "@cf/openai/whisper-large-v3-turbo";
/** ~15 s of opus/aac at the bit rates MediaRecorder uses (the client asks for 32 kbit/s and stops at 12 s). */
export const VOICE_MAX_BYTES = 512 * 1024;
/** Too small to hold speech (a header-only clip). */
export const VOICE_MIN_BYTES = 200;
export const VOICE_DEFAULT_DAILY_CAP = 500;
/** Mutable for tests. */
export const VOICE_CONFIG = { whisperTimeoutMs: 10_000 };

/** The canned answer of fixture mode / no AI binding (synthetic; the fixture search knows these places). */
export const FIXTURE_VOICE: VoiceAnswer = { said: "我要去 Toa Payoh 巴刹", heard: "Toa Payoh 巴刹", lang: "zh", queries: ["Toa Payoh"] };

export interface VoiceAnswer {
  /** The transcript (Claude's lightly tidied copy when it ran). Not shown to the person. */
  said: string;
  /** 2.0.6: one short clean line of what they asked for (Claude, mishearings fixed); `said` when Claude was skipped. */
  heard: string;
  /** Whisper's language code ("zh", "en", …), "" when unknown. */
  lang: string;
  queries: string[];
}

const capKey = (now: number) => `voice:cap:${sgDay(now)}`;

function voiceCap(env: Env): number {
  const raw = env.VOICE_DAILY_CAP;
  if (raw === undefined || raw === "") return VOICE_DEFAULT_DAILY_CAP;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : VOICE_DEFAULT_DAILY_CAP;
}

const log = (reason: string) => console.warn("voice", reason);


/**
 * Whisper's known filler hallucinations on quiet tails (subtitle credits, "thanks for watching"), removed before
 * anything else sees the text. 2.0.5-rc.1 measurement: an `initial_prompt` with Singapore place names fixed some
 * spellings but made "中文字幕志愿者 李宗盛" tails and > 7 s answers common, so no prompt is sent; Claude fixes
 * mishearings (红帽桥 → 宏茂桥) instead.
 */
const HALLUCINATIONS = /(中文字幕志愿者|字幕志愿者|李宗盛|字幕由\S*提供|请不吝点赞|订阅我的频道|谢谢观看|謝謝觀看|thanks? (you )?for watching[.!]?|please subscribe[.!]?)/giu;


/** Whisper's text → one tidy line, Simplified characters, ≤ 300 chars. */
export function cleanTranscript(text: string): string {
  return toSimplified(text.normalize("NFKC"))
    .replace(HALLUCINATIONS, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s,，。.、]+|[\s,，、]+$/g, "")
    .slice(0, VOICE_MAX_TEXT);
}

/**
 * The answer from the transcript and Claude's result: Claude's queries and tidied words when it helped,
 * otherwise the transcript itself as the only query (the normal search, aliases and its own AI layer still run).
 */
export function shapeVoice(said: string, lang: string, ai: VoiceAiResult): VoiceAnswer {
  if (!said) return { said: "", heard: "", lang, queries: [] };
  if (!ai.ok) return { said, heard: said, lang, queries: [said] };
  const queries = ai.queries.map((q) => q.trim()).filter(Boolean).slice(0, VOICE_MAX_QUERIES);
  const tidy = cleanTranscript(ai.said || "");
  const heard = cleanTranscript(ai.heard || "").slice(0, VOICE_HEARD_MAX);
  return { said: tidy || said, heard: heard || queries[0] || tidy || said, lang, queries: queries.length ? queries : [said] };
}

/** Bytes → base64 (chunked: String.fromCharCode on 512 KB at once overflows the stack). */
export function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Reads the body up to `max` bytes; null when it is larger. */
async function readCapped(request: Request, max: number): Promise<Uint8Array | null> {
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.byteLength;
  }
  return out;
}

const AUDIO_TYPE = /^(audio\/[a-z0-9.+-]+|video\/(webm|mp4))\s*(;|$)/i;

interface WhisperOut {
  text?: string;
  transcription_info?: { language?: string };
}

async function whisper(env: Env, audio: Uint8Array): Promise<WhisperOut> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, rej) => (timer = setTimeout(() => rej(new Error("timeout")), VOICE_CONFIG.whisperTimeoutMs)));
  try {
    const run = env.AI!.run(WHISPER_MODEL as never, {
      audio: toBase64(audio),
      task: "transcribe",
      // Skips silence before decoding: fewer "thank you for watching" hallucinations on quiet clips.
      vad_filter: true,
      condition_on_previous_text: false,
    } as never) as Promise<WhisperOut>;
    return await Promise.race([run, late]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export async function handleVoice(request: Request, env: Env, ctx: Pick<ExecutionContext, "waitUntil">, now = Date.now()): Promise<Response> {
  if (request.method !== "POST") return errorResponse(405, "method_not_allowed", "Method not allowed.");
  const declared = Number(request.headers.get("Content-Length") ?? "0");
  if (declared > VOICE_MAX_BYTES) return errorResponse(413, "too_large", "The recording is too long.");
  const ip = request.headers.get("CF-Connecting-IP");
  const wait = await checkLimit("voice", ip, now);
  if (wait !== null) {
    return errorResponse(429, "rate_limited", "Too many requests. Please wait a moment and try again.", { "Retry-After": String(wait) });
  }
  if (!AUDIO_TYPE.test(request.headers.get("Content-Type") ?? "")) return errorResponse(415, "unsupported_type", "Send an audio recording.");
  const audio = await readCapped(request, VOICE_MAX_BYTES);
  if (!audio) return errorResponse(413, "too_large", "The recording is too long.");
  if (audio.byteLength < VOICE_MIN_BYTES) return errorResponse(400, "too_short", "The recording is empty.");

  const noStore = { "Cache-Control": "no-store" };
  if (fixtureMode(env) || !env.AI) return json(FIXTURE_VOICE, 200, noStore);

  // Daily clip cap (KV, approximate; counted before Whisper so failures count too). KV down → fail closed.
  const ck = capKey(now);
  try {
    const used = Number((await env.TOKEN_KV.get(ck)) ?? "0") || 0;
    if (used >= voiceCap(env)) {
      log("over_cap");
      return errorResponse(429, "voice_cap", "Voice search is resting for today. Please type.");
    }
    await env.TOKEN_KV.put(ck, String(used + 1), { expirationTtl: 2 * 86_400 });
  } catch {
    log("over_cap");
    return errorResponse(429, "voice_cap", "Voice search is resting for today. Please type.");
  }

  let out: WhisperOut;
  try {
    out = await whisper(env, audio);
  } catch (err) {
    // The error class only: never the audio or any text.
    const timeout = err instanceof Error && err.message === "timeout";
    log(timeout ? "whisper_timeout" : "whisper_error");
    return errorResponse(timeout ? 504 : 502, timeout ? "voice_timeout" : "voice_failed", "Could not hear that. Please try again.");
  }
  const said = cleanTranscript(typeof out.text === "string" ? out.text : "");
  const lang = typeof out.transcription_info?.language === "string" ? out.transcription_info.language.slice(0, 8) : "";
  if (!said) return json({ said: "", heard: "", lang, queries: [] } satisfies VoiceAnswer, 200, noStore);
  const ai = await aiVoice(env, said, ip, ctx, now);
  return json(shapeVoice(said, lang, ai), 200, noStore);
}
