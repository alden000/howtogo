/**
 * 2.0.5 multilingual voice: POST /api/voice (Whisper on Workers AI → Traditional→Simplified → Claude).
 * Workers AI is never called: `AI` is a fake binding; Anthropic is answered by the fetch stub.
 */
import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index.embed";
import { AI_MODEL, VOICE_CACHE_PREFIX, cacheKey } from "../src/ai";
import { resetRateLimit } from "../src/ratelimit";
import { T2S_TOKENS, toSimplified } from "../src/t2s";
import { FIXTURE_VOICE, VOICE_MAX_BYTES, WHISPER_MODEL, cleanTranscript, shapeVoice, toBase64 } from "../src/voice";
import { jsonRes, stubFetch } from "./helpers";

type E = typeof env;
const clip = (n = 4000) => new Uint8Array(n).map((_, i) => i % 251);

interface FakeAi {
  calls: { model: string; input: Record<string, unknown> }[];
  binding: Ai;
}
function fakeAi(answer: unknown | (() => Promise<unknown>)): FakeAi {
  const calls: FakeAi["calls"] = [];
  const binding = {
    run: async (model: string, input: Record<string, unknown>) => {
      calls.push({ model, input });
      return typeof answer === "function" ? (answer as () => Promise<unknown>)() : answer;
    },
  } as unknown as Ai;
  return { calls, binding };
}

let ipN = 0;
async function post(e: E, body: BodyInit | null = clip(), headers: Record<string, string> = {}, ip = `198.51.100.${++ipN % 250}`) {
  const ctx = createExecutionContext();
  const res = await worker.fetch(
    new Request("https://api.test/api/voice", { method: "POST", body, headers: { "Content-Type": "audio/webm;codecs=opus", "CF-Connecting-IP": ip, ...headers } }),
    e,
    ctx,
  );
  await waitOnExecutionContext(ctx);
  return res;
}

const claude = (out: unknown, stop_reason = "end_turn") =>
  jsonRes({
    id: "msg_test",
    type: "message",
    role: "assistant",
    model: AI_MODEL,
    content: [{ type: "text", text: JSON.stringify(out) }],
    stop_reason,
    stop_sequence: null,
    stop_details: null,
    usage: { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
  });

const liveEnv = (ai: FakeAi, over: Partial<E> = {}): E => ({ ...env, FIXTURE_MODE: "0", AI: ai.binding, ANTHROPIC_API_KEY: "sk-ant-test-not-a-real-key", ...over }) as E;

let logs: unknown[][] = [];
beforeAll(async () => {
  await import("../src/claude");
}, 60_000);
beforeEach(async () => {
  resetRateLimit();
  logs = [];
  for (const k of ["warn", "error", "log", "info"] as const) vi.spyOn(console, k).mockImplementation((...a: unknown[]) => void logs.push(a));
  const keys = await env.TOKEN_KV.list();
  await Promise.all(keys.keys.map((k) => env.TOKEN_KV.delete(k.name)));
});
afterEach(() => vi.restoreAllMocks());

describe("Traditional → Simplified", () => {
  it("every table token is one traditional + one different simplified character", () => {
    for (const t of T2S_TOKENS()) {
      const cps = [...t];
      expect(cps.length, t).toBe(2);
      expect(cps[0], t).not.toBe(cps[1]);
    }
  });
  it("converts place and transport words, leaves Latin, digits and simplified text alone", () => {
    expect(toSimplified("我要去陳篤生醫院")).toBe("我要去陈笃生医院");
    expect(toSimplified("大巴窯巴剎")).toBe("大巴窯巴刹".replace("窯", "窑"));
    expect(toSimplified("濱海灣花園 地鐵站 2號出口")).toBe("滨海湾花园 地铁站 2号出口");
    expect(toSimplified("I want go Toa Payoh lah")).toBe("I want go Toa Payoh lah");
    expect(toSimplified("我要去宏茂桥")).toBe("我要去宏茂桥");
  });
  it("cleanTranscript: NFKC, Simplified, one line, ≤ 300 chars", () => {
    expect(cleanTranscript("  我要去\n  Ｔｏａ Payoh   巴剎 ")).toBe("我要去 Toa Payoh 巴刹");
    expect(cleanTranscript("啊".repeat(400)).length).toBe(300);
    // Whisper's subtitle-credit hallucinations on quiet tails are dropped.
    expect(cleanTranscript("我要去。 Toa Payoh,巴刹, 中文字幕志愿者 李宗盛")).toBe("我要去。 Toa Payoh,巴刹");
    expect(cleanTranscript("Thank you for watching.")).toBe("");
  });
});

describe("shapeVoice", () => {
  it("Claude ok → its queries and tidied words", () => {
    expect(shapeVoice("我要去 toa payoh 巴刹", "zh", { ok: true, queries: ["Toa Payoh market", " "], said: "我要去 Toa Payoh 巴剎", heard: " Toa Payoh 巴剎 ", cached: false })).toEqual({
      said: "我要去 Toa Payoh 巴刹",
      heard: "Toa Payoh 巴刹",
      lang: "zh",
      queries: ["Toa Payoh market"],
    });
  });
  it("Claude ok but heard empty → the first query", () => {
    expect(shapeVoice("or else you don't borrow Market", "en", { ok: true, queries: ["Tiong Bahru Market"], said: "", heard: " ", cached: false }).heard).toBe("Tiong Bahru Market");
  });
  it("Claude over cap / failed → queries = [said], heard = said", () => {
    expect(shapeVoice("Tan Tock Seng", "en", { ok: false, reason: "over_cap" })).toEqual({ said: "Tan Tock Seng", heard: "Tan Tock Seng", lang: "en", queries: ["Tan Tock Seng"] });
    const t = shapeVoice("Tan Tock Seng", "en", { ok: false, reason: "timeout" });
    expect(t.queries).toEqual(["Tan Tock Seng"]);
    expect(t.heard).toBe("Tan Tock Seng");
  });
  it("nothing heard → no queries", () => {
    expect(shapeVoice("", "", { ok: false, reason: "off" })).toEqual({ said: "", heard: "", lang: "", queries: [] });
  });
  it("base64 of a large clip (no stack overflow) matches btoa", () => {
    const b = clip(300_000);
    expect(toBase64(b).length).toBe(Math.ceil(b.length / 3) * 4);
    expect(toBase64(new Uint8Array([104, 105]))).toBe(btoa("hi"));
  });
});

describe("POST /api/voice", () => {
  it("fixture mode → the canned answer, Whisper never runs", async () => {
    const ai = fakeAi({ text: "x" });
    const res = await post(liveEnv(ai, { FIXTURE_MODE: "1" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(FIXTURE_VOICE);
    expect(ai.calls).toHaveLength(0);
  });
  it("no AI binding → the canned answer", async () => {
    const res = await post({ ...env, FIXTURE_MODE: "0", AI: undefined } as E);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(FIXTURE_VOICE);
  });
  it("too large → 413 (declared and streamed)", async () => {
    const ai = fakeAi({ text: "x" });
    const big = clip(VOICE_MAX_BYTES + 1);
    const r1 = await post(liveEnv(ai), big);
    expect(r1.status).toBe(413);
    // A chunked body without Content-Length is counted while reading.
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        for (let i = 0; i < 9; i++) c.enqueue(clip(64 * 1024));
        c.close();
      },
    });
    const r2 = await post(liveEnv(ai), stream);
    expect(r2.status).toBe(413);
    expect(ai.calls).toHaveLength(0);
  });
  it("not audio → 415; empty → 400; GET → 405", async () => {
    const ai = fakeAi({ text: "x" });
    expect((await post(liveEnv(ai), clip(), { "Content-Type": "application/json" })).status).toBe(415);
    expect((await post(liveEnv(ai), new Uint8Array(10))).status).toBe(400);
    const ctx = createExecutionContext();
    const get = await worker.fetch(new Request("https://api.test/api/voice"), liveEnv(ai), ctx);
    expect(get.status).toBe(405);
  });
  it("per-IP rate limit: 10 a minute, then 429 with Retry-After", async () => {
    const e = { ...env, FIXTURE_MODE: "1" } as E;
    for (let i = 0; i < 10; i++) expect((await post(e, clip(), {}, "203.0.113.9")).status).toBe(200);
    const r = await post(e, clip(), {}, "203.0.113.9");
    expect(r.status).toBe(429);
    expect(Number(r.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect((await post(e, clip(), {}, "203.0.113.10")).status).toBe(200);
  });
  it("Whisper (no language forced) → Simplified → Claude → { said, heard, lang, queries }", async () => {
    const ai = fakeAi({ text: " 我要去 Toa Payoh 巴剎 ", transcription_info: { language: "zh" } });
    const { calls } = stubFetch(() => claude({ queries: ["Toa Payoh Lorong 4 Market", "Toa Payoh"], said: "我要去 Toa Payoh 巴刹", heard: "Toa Payoh 巴刹" }));
    const res = await post(liveEnv(ai), clip(), { "Content-Type": "audio/mp4" });
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ said: "我要去 Toa Payoh 巴刹", heard: "Toa Payoh 巴刹", lang: "zh", queries: ["Toa Payoh Lorong 4 Market", "Toa Payoh"] });
    expect(ai.calls).toHaveLength(1);
    expect(ai.calls[0]!.model).toBe(WHISPER_MODEL);
    expect(ai.calls[0]!.input).not.toHaveProperty("language");
    expect(typeof ai.calls[0]!.input.audio).toBe("string");
    // Claude got only the Simplified transcript.
    const body = JSON.parse(calls[0]!.body!);
    expect(body.messages).toEqual([{ role: "user", content: "我要去 Toa Payoh 巴刹" }]);
    // Never the transcript in logs.
    expect(JSON.stringify(logs)).not.toContain("Toa Payoh");
  });
  it("the same transcript again is served from the KV cache (no second Claude call)", async () => {
    const ai = fakeAi({ text: "Tan Tock Seng hospital lah", transcription_info: { language: "en" } });
    const { calls } = stubFetch(() => claude({ queries: ["Tan Tock Seng Hospital"], said: "Tan Tock Seng hospital lah", heard: "Tan Tock Seng Hospital" }));
    await post(liveEnv(ai));
    const again = await post(liveEnv(ai));
    expect(await again.json()).toMatchObject({ queries: ["Tan Tock Seng Hospital"], heard: "Tan Tock Seng Hospital" });
    expect(calls).toHaveLength(1);
  });
  it("the Tiong Bahru mishearing → heard is Claude's clean line, not the raw transcript", async () => {
    const ai = fakeAi({ text: "or else you don't borrow Market", transcription_info: { language: "en" } });
    stubFetch(() => claude({ queries: ["Tiong Bahru Market"], said: "Tiong Bahru Market", heard: "Tiong Bahru Market" }));
    const out = await (await post(liveEnv(ai))).json<{ heard: string; queries: string[] }>();
    expect(out.heard).toBe("Tiong Bahru Market");
    expect(out.queries).toEqual(["Tiong Bahru Market"]);
  });
  it("cache key is v2: an old v1 entry (no heard) is not reused", async () => {
    expect(VOICE_CACHE_PREFIX).toBe("ai:voice:v2");
    const ai = fakeAi({ text: "Tiong Bahru market", transcription_info: { language: "en" } });
    const e = liveEnv(ai);
    await e.TOKEN_KV.put(await cacheKey("Tiong Bahru market", "ai:voice:v1"), JSON.stringify({ queries: ["OLD"], said: "OLD" }));
    const { calls } = stubFetch(() => claude({ queries: ["Tiong Bahru Market"], said: "Tiong Bahru market", heard: "Tiong Bahru Market" }));
    expect(await (await post(e)).json()).toMatchObject({ heard: "Tiong Bahru Market", queries: ["Tiong Bahru Market"] });
    expect(calls).toHaveLength(1);
  });
  it("Claude over AI_DAILY_CAP → still 200 with queries = [said]", async () => {
    const ai = fakeAi({ text: "Bishan MRT", transcription_info: { language: "en" } });
    stubFetch(() => {
      throw new Error("unexpected Anthropic call");
    });
    const res = await post(liveEnv(ai, { AI_DAILY_CAP: "0" }));
    expect(await res.json()).toEqual({ said: "Bishan MRT", heard: "Bishan MRT", lang: "en", queries: ["Bishan MRT"] });
  });
  it("Claude failing → queries = [said]", async () => {
    const ai = fakeAi({ text: "Bedok Interchange", transcription_info: { language: "en" } });
    stubFetch(() => jsonRes({ type: "error", error: { type: "api_error", message: "x" } }, 500));
    const res = await post(liveEnv(ai));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ queries: ["Bedok Interchange"], heard: "Bedok Interchange" });
  });
  it("silence → said '' and no queries (Claude not called)", async () => {
    const ai = fakeAi({ text: "", transcription_info: { language: "en" } });
    stubFetch(() => {
      throw new Error("unexpected");
    });
    const res = await post(liveEnv(ai));
    expect(await res.json()).toEqual({ said: "", heard: "", lang: "en", queries: [] });
  });
  it("VOICE_DAILY_CAP reached → 429 voice_cap (Whisper not run)", async () => {
    const ai = fakeAi({ text: "x" });
    const e = liveEnv(ai, { VOICE_DAILY_CAP: "1" });
    stubFetch(() => claude({ queries: ["x"], said: "x", heard: "x" }));
    expect((await post(e)).status).toBe(200);
    const r = await post(e);
    expect(r.status).toBe(429);
    expect(((await r.json()) as { error: { code: string } }).error.code).toBe("voice_cap");
    expect(ai.calls).toHaveLength(1);
  });
  it("Whisper error → 502 voice_failed, never 500, nothing about the clip logged", async () => {
    const ai = fakeAi(() => Promise.reject(new Error("InferenceUpstreamError: secret detail")));
    const res = await post(liveEnv(ai));
    expect(res.status).toBe(502);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("voice_failed");
    expect(JSON.stringify(logs)).not.toContain("secret detail");
  });
  it("/api/health reports voice", async () => {
    const ctx = createExecutionContext();
    const res = await worker.fetch(new Request("https://api.test/api/health"), liveEnv(fakeAi({})), ctx);
    expect(((await res.json()) as { voice: string }).voice).toBe("on");
  });
});
